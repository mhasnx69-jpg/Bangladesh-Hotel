-- Hotel Kollol one-time hosted database initialization.

-- Run ONCE in Supabase SQL Editor on a brand-new project, after creating the hotel_app login role.

-- Equivalent to: npm run db:init (schema + migrations 002-005 + sample catalog seed).

BEGIN;

-- Both embedded PostgreSQL and a Supabase database use these tables and policies.
-- The runtime role owns no tables. Identity is installed per transaction by the server.
CREATE SCHEMA IF NOT EXISTS hotel;
SET search_path TO hotel, pg_catalog;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='hotel_runtime') THEN
  CREATE ROLE hotel_runtime NOLOGIN;
END IF; END $$;
GRANT USAGE ON SCHEMA hotel TO hotel_runtime;
CREATE FUNCTION actor() RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('hotel.actor',true),'') $$;
CREATE FUNCTION duty() RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('hotel.duty',true),'public') $$;
CREATE TABLE media(id text PRIMARY KEY, caption text NOT NULL, encoded text NOT NULL);
CREATE TABLE settings (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE rooms (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE content (id text PRIMARY KEY, section text NOT NULL, data jsonb NOT NULL, published boolean NOT NULL DEFAULT false, previous jsonb);
CREATE TABLE offers (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE blocks (id text PRIMARY KEY, room text REFERENCES rooms, arrival date NOT NULL, departure date NOT NULL, units int NOT NULL CHECK(units>0), CHECK(departure>arrival));
CREATE TABLE staff (id text PRIMARY KEY, email text UNIQUE NOT NULL, role text NOT NULL, active boolean NOT NULL DEFAULT true, hash text, factor text, last_counter bigint NOT NULL DEFAULT -1, invite_hash text, invite_expiry timestamptz);
CREATE TABLE sessions (id text PRIMARY KEY, actor_id text NOT NULL, kind text NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE challenges (id text PRIMARY KEY, digest text NOT NULL, tries int NOT NULL DEFAULT 0, expires timestamptz NOT NULL);
CREATE TABLE limits (id text PRIMARY KEY, count int NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE bookings (id text PRIMARY KEY, owner_id text NOT NULL, email text NOT NULL, room text NOT NULL REFERENCES rooms, arrival date NOT NULL, departure date NOT NULL, guests int NOT NULL, status text NOT NULL CHECK(status IN ('hold','confirmed','in_house','departed','cancelled','no_show','expired')), expires timestamptz NOT NULL, quote jsonb NOT NULL, details jsonb NOT NULL, code text NOT NULL, source text NOT NULL, created timestamptz DEFAULT now(), CHECK(departure>arrival));
ALTER TABLE bookings ADD COLUMN client_key text;
CREATE UNIQUE INDEX booking_retry ON bookings(owner_id,client_key) WHERE client_key IS NOT NULL;
CREATE INDEX booking_window ON bookings(room,arrival,departure,status);
CREATE INDEX booking_owner ON bookings(owner_id);
CREATE INDEX booking_email ON bookings(email);
CREATE TABLE payments (id text PRIMARY KEY, booking text REFERENCES bookings, amount int NOT NULL, method text NOT NULL, status text NOT NULL, ref text UNIQUE, data jsonb NOT NULL DEFAULT '{}', created timestamptz DEFAULT now());
CREATE TABLE requests (id text PRIMARY KEY, booking text REFERENCES bookings, kind text NOT NULL, message text NOT NULL, status text NOT NULL, reply text NOT NULL DEFAULT '', charge int NOT NULL DEFAULT 0, created timestamptz DEFAULT now());
CREATE TABLE reviews (id text PRIMARY KEY, booking text UNIQUE REFERENCES bookings, author text NOT NULL, score int NOT NULL CHECK(score BETWEEN 1 AND 5), message text NOT NULL, published boolean NOT NULL DEFAULT false);
CREATE TABLE enquiries (id text PRIMARY KEY, email text NOT NULL, message text NOT NULL, status text NOT NULL DEFAULT 'open', created timestamptz DEFAULT now());
CREATE TABLE profiles (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE points (booking text PRIMARY KEY REFERENCES bookings, owner_id text NOT NULL, amount int NOT NULL);
CREATE TABLE journal (id text PRIMARY KEY, category text NOT NULL, data jsonb NOT NULL, created timestamptz DEFAULT now());
CREATE TABLE audit (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id text NOT NULL, action text NOT NULL, target text NOT NULL, created timestamptz DEFAULT now());
-- Separate read/write policies prevent public visibility from granting editing rights.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['media','settings','rooms','content','offers','blocks','staff','sessions','challenges','limits','bookings','payments','requests','reviews','enquiries','profiles','points','journal','audit'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO hotel_runtime',t);
    EXECUTE format('CREATE POLICY trusted_server ON %I FOR ALL TO hotel_runtime USING (duty()=''system'') WITH CHECK (duty()=''system'')',t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['settings','rooms','offers','blocks'] LOOP
    EXECUTE format('CREATE POLICY readable ON %I FOR SELECT USING (true)',t);
    EXECUTE format('CREATE POLICY manage ON %I FOR ALL USING (duty() IN (''owner'',''manager'')) WITH CHECK (duty() IN (''owner'',''manager''))',t);
  END LOOP;
END $$;
CREATE POLICY media_read ON media FOR SELECT USING (true);
CREATE POLICY media_write ON media FOR INSERT WITH CHECK(duty() IN ('owner','manager'));
CREATE POLICY content_read ON content FOR SELECT USING (published OR duty() IN ('owner','manager','marketing','restaurant'));
CREATE POLICY content_edit ON content FOR ALL USING (duty() IN ('owner','manager') OR (duty()='marketing' AND section IN ('blog','faq')) OR (duty()='restaurant' AND section='dining')) WITH CHECK (duty() IN ('owner','manager') OR (duty()='marketing' AND section IN ('blog','faq')) OR (duty()='restaurant' AND section='dining'));
CREATE POLICY booking_read ON bookings FOR SELECT USING (owner_id=actor() OR duty() IN ('owner','manager','reception','accounts'));
-- All booking mutations use transactional server routines that keep snapshots immutable.
CREATE POLICY profile_read ON profiles FOR SELECT USING (id=actor() OR duty() IN ('owner','manager','reception'));
CREATE POLICY profile_edit ON profiles FOR ALL USING (id=actor()) WITH CHECK (id=actor());
CREATE POLICY point_read ON points FOR SELECT USING (owner_id=actor() OR duty() IN ('owner','manager'));
CREATE POLICY requests_read ON requests FOR SELECT USING (EXISTS (SELECT 1 FROM bookings b WHERE b.id=booking) OR duty() IN ('housekeeping','maintenance','restaurant') AND kind=CASE duty() WHEN 'housekeeping' THEN 'housekeeping' WHEN 'maintenance' THEN 'maintenance' ELSE 'dining' END);
CREATE POLICY request_update ON requests FOR UPDATE USING (duty() IN ('owner','manager','reception') OR (duty()='housekeeping' AND kind='housekeeping') OR (duty()='maintenance' AND kind='maintenance') OR (duty()='restaurant' AND kind='dining'));
CREATE POLICY pay_read ON payments FOR SELECT USING (EXISTS (SELECT 1 FROM bookings b WHERE b.id=booking));
CREATE POLICY reviews_read ON reviews FOR SELECT USING (published OR duty() IN ('owner','manager','marketing') OR EXISTS (SELECT 1 FROM bookings b WHERE b.id=booking AND b.owner_id=actor()));
CREATE POLICY reviews_moderate ON reviews FOR UPDATE USING (duty() IN ('owner','manager','marketing'));
CREATE POLICY inbox_read ON enquiries FOR ALL USING (duty() IN ('owner','manager','reception'));
CREATE POLICY journal_manage ON journal FOR ALL USING (duty() IN ('owner','manager') OR (duty()='marketing' AND category='campaign') OR (duty()='housekeeping' AND category='housekeeping') OR (duty()='maintenance' AND category='maintenance')) WITH CHECK (duty() IN ('owner','manager') OR (duty()='marketing' AND category='campaign') OR (duty()='housekeeping' AND category='housekeeping') OR (duty()='maintenance' AND category='maintenance'));
CREATE POLICY audit_read ON audit FOR SELECT USING (duty()='owner');
CREATE POLICY audit_append ON audit FOR INSERT WITH CHECK (actor_id=actor());
REVOKE UPDATE, DELETE, TRUNCATE ON audit FROM hotel_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA hotel TO hotel_runtime;


-- Run in one transaction. Existing booking references and guest bills stay intact.
SET LOCAL search_path TO hotel, public;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS order_data jsonb;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS register_key text;
CREATE UNIQUE INDEX IF NOT EXISTS order_request_key ON requests(register_key) WHERE register_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS order_receipts(
  id text PRIMARY KEY, order_id text NOT NULL REFERENCES requests, amount integer NOT NULL CHECK(amount>0),
  method text NOT NULL CHECK(method IN ('cash','wallet','card')), actor_id text NOT NULL,
  request_key text UNIQUE NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE order_receipts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON order_receipts TO hotel_runtime;
DROP POLICY IF EXISTS receipt_read ON order_receipts;
CREATE POLICY receipt_read ON order_receipts FOR SELECT USING(duty() IN ('system','owner','manager','accounts','restaurant','reception'));
DROP POLICY IF EXISTS receipt_insert ON order_receipts;
CREATE POLICY receipt_insert ON order_receipts FOR INSERT WITH CHECK(duty()='system');
DROP POLICY IF EXISTS desk_orders_read ON requests;
CREATE POLICY desk_orders_read ON requests FOR SELECT USING(kind='dining' AND duty() IN ('owner','manager','accounts','restaurant','reception'));
INSERT INTO settings(id,data) VALUES ('sales','{"online":true,"desk":true,"dining":true,"rules":[],"version":1}') ON CONFLICT DO NOTHING;
-- Legacy dining requests already hold the original charge. Do not reprice them against today's menu.
UPDATE requests SET order_data=jsonb_build_object('channel','room','customer','','note','','lines',
  jsonb_build_array(jsonb_build_object('item','','name',message,'quantity',1,'unit',charge)),
  'subtotal',charge,'service',0,'tax',0,'total',charge,'version',1)
WHERE kind='dining' AND order_data IS NULL;



SET LOCAL search_path TO hotel, pg_catalog;
INSERT INTO settings VALUES ('property', '{"name": "Hotel Kollol", "nameBn": "হোটেল কল্লোল", "locality": "Cox’s Bazar", "localityBn": "কক্সবাজার", "hero": "/images/hero.webp", "tax": 10, "service": 5, "usd": 122, "payHotel": true, "cutoff": 48, "checkin": "14:00", "checkout": "11:00", "phone": "+8801886777711", "whatsapp": "", "address": "Laboni Beach Point, Hotel Motel Zone, Sea Beach Road, Cox’s Bazar", "map": "", "email": "reservation@hotelkollolbd.com", "accent": "#18594d", "breakfast": 650, "pickup": 1800, "extraBed": 1200, "pointsPer": 100, "refundThreshold": 10000, "welcome": "A short walk from Laboni Beach.", "welcomeBn": "লাবণী সৈকত থেকে কয়েক পা।", "intro": "Family rooms, an outdoor pool and a restaurant on Sea Beach Road. Book here or call the front desk, and we will hold the room for you.", "introBn": "সি বিচ রোডে পরিবারের জন্য রুম, খোলা সুইমিংপুল আর রেস্তোরাঁ। এখানে বুক করুন অথবা রিসেপশনে ফোন দিন, আমরা রুম রেখে দেব।"}'::jsonb);
INSERT INTO rooms VALUES ('executive-couple', '{"en": "Executive Couple Room", "bn": "এক্সিকিউটিভ কাপল রুম", "bodyEn": "A comfortable base for two near Laboni Beach.", "bodyBn": "লাবণী সৈকতের কাছে দুজনের অবকাশযাপনের ঘর।", "photo": "/images/room-garden.webp", "size": 28, "capacity": 2, "base": 6250, "units": 5, "weekend": 6750, "floor": 4063, "ceiling": 18750, "bed": "Double bed", "bedBn": "ডাবল বেড", "active": true, "seasonFrom": "", "seasonTo": "", "seasonRate": 6250}'::jsonb);
INSERT INTO rooms VALUES ('deluxe-pool', '{"en": "Deluxe Couple Pool View", "bn": "ডিলাক্স কাপল পুল ভিউ", "bodyEn": "A double room overlooking the pool.", "bodyBn": "পুলের দিকে মুখ করা ডাবল রুম।", "photo": "/images/room-deluxe.webp", "size": 32, "capacity": 2, "base": 7200, "units": 4, "weekend": 7700, "floor": 4680, "ceiling": 21600, "bed": "Double bed", "bedBn": "ডাবল বেড", "active": true, "seasonFrom": "", "seasonTo": "", "seasonRate": 7200}'::jsonb);
INSERT INTO rooms VALUES ('premium-sea', '{"en": "Premium Four Bed Sea View", "bn": "প্রিমিয়াম ফোর বেড সি ভিউ", "bodyEn": "Room for the family with a view towards the Bay of Bengal.", "bodyBn": "বঙ্গোপসাগরের দিকে মুখ করা পরিবারের জন্য প্রশস্ত ঘর।", "photo": "/images/room-suite.webp", "size": 48, "capacity": 4, "base": 10500, "units": 2, "weekend": 11000, "floor": 6825, "ceiling": 31500, "bed": "Family beds", "bedBn": "ফ্যামিলি বেড", "active": true, "seasonFrom": "", "seasonTo": "", "seasonRate": 10500}'::jsonb);
INSERT INTO rooms VALUES ('standard-triple', '{"en": "Standard Triple City View", "bn": "স্ট্যান্ডার্ড ট্রিপল সিটি ভিউ", "bodyEn": "A city-facing option for three guests.", "bodyBn": "তিনজনের জন্য শহরমুখী ঘর।", "photo": "/images/room-deluxe.webp", "size": 36, "capacity": 3, "base": 7500, "units": 3, "weekend": 8000, "floor": 4875, "ceiling": 22500, "bed": "Family beds", "bedBn": "ফ্যামিলি বেড", "active": true, "seasonFrom": "", "seasonTo": "", "seasonRate": 7500}'::jsonb);
INSERT INTO rooms VALUES ('deluxe-four', '{"en": "Deluxe Four Bed City View", "bn": "ডিলাক্স ফোর বেড সিটি ভিউ", "bodyEn": "City views and space for a shared stay.", "bodyBn": "একসঙ্গে থাকার জন্য শহরমুখী ঘর।", "photo": "/images/room-suite.webp", "size": 42, "capacity": 4, "base": 9000, "units": 3, "weekend": 9500, "floor": 5850, "ceiling": 27000, "bed": "Family beds", "bedBn": "ফ্যামিলি বেড", "active": true, "seasonFrom": "", "seasonTo": "", "seasonRate": 9000}'::jsonb);
INSERT INTO rooms VALUES ('standard-four', '{"en": "Standard Four Bed City View", "bn": "স্ট্যান্ডার্ড ফোর বেড সিটি ভিউ", "bodyEn": "A practical family room on the city side.", "bodyBn": "পরিবারের জন্য শহরের দিকে মুখ করা ঘর।", "photo": "/images/room-garden.webp", "size": 38, "capacity": 4, "base": 8250, "units": 3, "weekend": 8750, "floor": 5363, "ceiling": 24750, "bed": "Family beds", "bedBn": "ফ্যামিলি বেড", "active": true, "seasonFrom": "", "seasonTo": "", "seasonRate": 8250}'::jsonb);
INSERT INTO rooms VALUES ('deluxe-sea', '{"en": "Deluxe Couple Pool & Sea View", "bn": "ডিলাক্স কাপল পুল ও সি ভিউ", "bodyEn": "A coastal outlook for a stay for two.", "bodyBn": "দুজনের জন্য উপকূলমুখী ঘর।", "photo": "/images/room-deluxe.webp", "size": 34, "capacity": 2, "base": 8000, "units": 3, "weekend": 8500, "floor": 5200, "ceiling": 24000, "bed": "Double bed", "bedBn": "ডাবল বেড", "active": true, "seasonFrom": "", "seasonTo": "", "seasonRate": 8000}'::jsonb);
INSERT INTO offers VALUES ('COAST10', '{"en": "10% off when you stay two nights or more", "bn": "দুই রাত বা তার বেশি থাকলে ১০% ছাড়", "percent": 10, "active": true, "from": "", "to": "", "minNights": 2}'::jsonb);
INSERT INTO content (id,section,data,published) VALUES ('morning-at-the-courtyard', 'dining', '{"slug": "morning-at-the-courtyard", "section": "dining", "en": "Paratha breakfast", "bn": "পরোটা দিয়ে সকালের নাশতা", "bodyEn": "This sample breakfast pairs paratha, an omelette and dal with seasonal fruit and milk tea. The price shown is for testing one breakfast order.", "bodyBn": "এই নমুনা নাশতায় পরোটা, অমলেট আর ডালের সঙ্গে আছে মৌসুমি ফল ও দুধ চা। এক জনের নাশতা অর্ডার করে দেখার জন্য নমুনা দাম দেওয়া হয়েছে।", "price": 480}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('coastal-fish-lunch', 'dining', '{"slug": "coastal-fish-lunch", "section": "dining", "en": "Coastal fish lunch", "bn": "দুপুরে মাছভাত", "bodyEn": "A sample lunch plate of rice, fish in a light tomato gravy, greens and lime. Use the demo price to try an order. Ask the restaurant about today''s fish and price when visiting.", "bodyBn": "এই নমুনা পদে ভাতের সঙ্গে টমেটোর হালকা ঝোলে মাছ, শাক আর এক টুকরো লেবু। দেখানো দামে অর্ডার করে দেখতে পারেন। হোটেলে গেলে সেদিনের মাছ ও দাম রেস্তোরাঁয় জেনে নিন।", "price": 790}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('garden-khichuri', 'dining', '{"slug": "garden-khichuri", "section": "dining", "en": "Vegetable khichuri", "bn": "সবজি খিচুড়ি", "bodyEn": "This sample menu pairs vegetable khichuri with a crisp aubergine slice and pickle. The price is illustrative.", "bodyBn": "নমুনা মেনুতে সবজি খিচুড়ির সঙ্গে আছে বেগুনভাজা আর আচার। এখানে নমুনা দাম দেখানো হয়েছে।", "price": 540}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('veranda-tea', 'dining', '{"slug": "veranda-tea", "section": "dining", "en": "Afternoon tea", "bn": "বিকেলের চা", "bodyEn": "A sample tea set for one with ginger tea, two vegetable shingara and tamarind chutney. The displayed price is for the preview.", "bodyBn": "নমুনা মেনুতে এক জনের জন্য আদা চায়ের সঙ্গে দুটো সবজির শিঙাড়া আর তেঁতুলের চাটনি রাখা হয়েছে। দামটি পরীক্ষা করে দেখার জন্য।", "price": 260}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('spa', 'experiences', '{"slug": "spa", "section": "experiences", "en": "Spa enquiry", "bn": "স্পা সম্পর্কে জিজ্ঞাসা", "bodyEn": "Try a sample enquiry with your preferred time. For an actual visit, ask reception which wellness services are currently offered and what they cost.", "bodyBn": "আপনার পছন্দের সময় দিয়ে একটি নমুনা অনুরোধ পাঠিয়ে দেখতে পারেন। হোটেলে যাওয়ার আগে রিসেপশনে জেনে নিন তখন কী কী সেবা চালু থাকবে আর খরচ কত।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('pool', 'experiences', '{"slug": "pool", "section": "experiences", "en": "Outdoor swimming pool", "bn": "খোলা আকাশের নিচে সুইমিংপুল", "bodyEn": "Hotel Kollol has an outdoor pool. Check with reception for opening hours and access details during your stay.", "bodyBn": "হোটেল কল্লোলে খোলা আকাশের নিচে একটি সুইমিংপুল আছে। আপনার থাকার সময় পুল কখন খোলা থাকবে আর ব্যবহারের নিয়ম কী, রিসেপশনে জেনে নিন।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('coastal-walk', 'experiences', '{"slug": "coastal-walk", "section": "experiences", "en": "A walk by the water", "bn": "সৈকত ধরে হাঁটা", "bodyEn": "Walk from Laboni Beach Point to the shore at your own pace. This is a self-guided outing. Check local beach notices before going close to the water.", "bodyBn": "লাবণী বিচ পয়েন্ট থেকে তীর ধরে নিজের মতো হেঁটে আসতে পারেন। এটি নিজে ঘুরে দেখার পরিকল্পনা। পানির কাছে যাওয়ার আগে সৈকতের স্থানীয় নির্দেশনা দেখে নিন।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('gatherings', 'experiences', '{"slug": "gatherings", "section": "experiences", "en": "Gatherings by the coast", "bn": "উপকূলে ছোট আয়োজন", "bodyEn": "The hotel offers meeting facilities. When enquiring, include your preferred date, group size and seating plan so the hotel can confirm the space and quote a price.", "bodyBn": "হোটেলে সভা আয়োজনের ব্যবস্থা আছে। পছন্দের তারিখ, অতিথির সংখ্যা আর বসার ধরন জানিয়ে যোগাযোগ করলে হল খালি আছে কি না ও খরচ কত, জেনে নিতে পারবেন।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('our-house', 'about', '{"slug": "our-house", "section": "about", "en": "Hotel Kollol at Laboni Beach Point", "bn": "লাবণী বিচ পয়েন্টে হোটেল কল্লোল", "bodyEn": "Hotel Kollol by J&Z Group stands on Sea Beach Road in the Hotel Motel Zone of Cox''s Bazar. Laboni Beach is a short walk away. The hotel lists family rooms, restaurants and an outdoor swimming pool. For reservations, call 01886-777711.", "bodyBn": "কক্সবাজারের হোটেল-মোটেল জোনে সি বিচ রোডে হোটেল কল্লোল বাই জে অ্যান্ড জেড গ্রুপ। সেখান থেকে অল্প হাঁটলেই লাবণী সৈকত। হোটেলে পরিবারের জন্য কক্ষ, রেস্তোরাঁ আর সুইমিংপুল আছে। বুকিংয়ের জন্য ফোন করতে পারেন ০১৮৮৬-৭৭৭৭১১ নম্বরে।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('a-slow-first-morning', 'blog', '{"slug": "a-slow-first-morning", "section": "blog", "en": "A slow first morning on the coast", "bn": "উপকূলে প্রথম সকালের অবসর", "bodyEn": "Keep the first morning free. Have breakfast, fill your water bottle and ask where to join the beach path. A short walk leaves the rest of the day open for lunch, a nap or another look at the water.", "bodyBn": "প্রথম সকালটা সময়সূচির বাইরে রাখুন। নাশতা সেরে পানির বোতল ভরে নিন, তারপর সৈকতে যাওয়ার পথ জেনে বেরিয়ে পড়ুন। অল্প একটু হাঁটলেই দুপুরের খাবার, ঘুম কিংবা আবার সমুদ্র দেখার জন্য দিনের অনেকটা বাকি থাকবে।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('rainy-afternoon', 'blog', '{"slug": "rainy-afternoon", "section": "blog", "en": "When rain changes the afternoon", "bn": "বিকেলের পরিকল্পনায় বৃষ্টি নামলে", "bodyEn": "Move the afternoon tea indoors, pick a table near the veranda and give the rain time to pass. A notebook, a pack of cards or a book takes up little space in a bag and can fill a long coastal shower.", "bodyBn": "বৃষ্টি নামলে বিকেলের চায়ের আসর ঘরে বসান। বারান্দার পাশের টেবিলে বসে একটু সময় দিন। ব্যাগে ছোট খাতা, এক প্যাকেট তাস কিংবা একটা বই থাকলে বর্ষার দীর্ঘ বিকেলটাও নিজের মতো কাটে।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('packing-for-the-shore', 'blog', '{"slug": "packing-for-the-shore", "section": "blog", "en": "What to pack for a beach walk", "bn": "সৈকতে হাঁটার ব্যাগে কী নেবেন", "bodyEn": "Pack a refillable bottle, a hat and a dry pouch for your phone. Keep a small bag for wrappers and leave enough daylight for the walk back. Check local beach notices before going close to the water.", "bodyBn": "পানি ভরার বোতল, টুপি আর ফোন শুকনো রাখার থলি সঙ্গে রাখুন। মোড়ক ফেলার জন্য ছোট ব্যাগ নিন। দিনের আলো থাকতে ফেরার মতো সময় হাতে রাখুন। পানির কাছে যাওয়ার আগে সৈকতের স্থানীয় নির্দেশনা দেখে নিন।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('choose-a-room', 'faq', '{"slug": "choose-a-room", "section": "faq", "en": "How do I find a room for my dates?", "bn": "আমার তারিখে খালি কক্ষ কীভাবে দেখব?", "bodyEn": "Choose your arrival date, departure date and guest count in the room search. Open a room to see its occupancy and price before continuing to guest details.", "bodyBn": "কক্ষ খোঁজার ঘরে আসা ও যাওয়ার তারিখ আর অতিথির সংখ্যা দিন। পছন্দের কক্ষটি খুললে কত জন থাকতে পারবেন এবং ভাড়া কত, তা দেখে অতিথির তথ্য দেওয়ার ধাপে যেতে পারবেন।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('food-allergies', 'faq', '{"slug": "food-allergies", "section": "faq", "en": "Can I ask about food allergies?", "bn": "খাবারে অ্যালার্জি থাকলে কী করব?", "bodyEn": "Tell the dining team which ingredients you need to avoid before placing an order. They can check the ingredients and preparation method with the kitchen.", "bodyBn": "অর্ডার দেওয়ার আগে কোন উপকরণগুলো এড়িয়ে চলতে হবে, খাবার পরিবেশনকারীকে জানান। তিনি রান্নাঘর থেকে উপকরণ আর রান্নার পদ্ধতি জেনে দিতে পারবেন।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('late-arrival', 'faq', '{"slug": "late-arrival", "section": "faq", "en": "What if I expect to arrive late?", "bn": "পৌঁছাতে দেরি হলে কী করব?", "bodyEn": "Include your expected arrival time with your booking. If your plans change, have your booking reference ready when you contact reception.", "bodyBn": "বুকিং করার সময় কখন পৌঁছাবেন বলে ভাবছেন, তা লিখে দিন। পরে পরিকল্পনা বদলালে রিসেপশনে যোগাযোগের সময় বুকিং নম্বরটি হাতের কাছে রাখুন।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('family-stays', 'faq', '{"slug": "family-stays", "section": "faq", "en": "How do I choose a room for my family?", "bn": "পরিবারের জন্য কক্ষ কীভাবে বেছে নেব?", "bodyEn": "Compare the guest limit and bed arrangement on each room page. If you need an extra bed, check the available extras and total price before confirming.", "bodyBn": "কক্ষের পাতায় কত জন থাকা যায় আর বিছানার ব্যবস্থা কেমন, মিলিয়ে দেখুন। বাড়তি বিছানা লাগলে বুকিং নিশ্চিত করার আগে অতিরিক্ত সুবিধার তালিকা ও মোট ভাড়া দেখে নিন।", "price": 0}'::jsonb, true);
INSERT INTO content (id,section,data,published) VALUES ('demo-booking', 'faq', '{"slug": "demo-booking", "section": "faq", "en": "Can I use this preview to reserve a real stay?", "bn": "এই নমুনা সাইটে কি সত্যিকারের কক্ষ বুক করা যায়?", "bodyEn": "Bookings in this local preview are test records. Use sample contact details while exploring. To reserve a real room at Hotel Kollol, call the hotel on 01886-777711.", "bodyBn": "লোকাল সাইটে বুকিং করলে পরীক্ষার জন্য একটি রেকর্ড তৈরি হয়। দেখে নেওয়ার সময় নমুনা যোগাযোগের তথ্য ব্যবহার করুন। হোটেল কল্লোলে সত্যিকারের কক্ষ বুক করতে হোটেলের ০১৮৮৬-৭৭৭৭১১ নম্বরে ফোন করুন।", "price": 0}'::jsonb, true);


-- Apply once, in a transaction. New local installations seed the catalog first.
SET LOCAL search_path TO hotel, public;
CREATE TABLE physical_rooms(
  id integer GENERATED BY DEFAULT AS IDENTITY (START WITH 101) PRIMARY KEY,
  room text NOT NULL REFERENCES rooms(id),
  label text NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'ready' CHECK(state IN ('ready','dirty','cleaning','inspection')),
  version integer NOT NULL DEFAULT 1
);
CREATE INDEX physical_rooms_type ON physical_rooms(room);
ALTER TABLE bookings ADD COLUMN physical_id integer REFERENCES physical_rooms;
ALTER TABLE bookings ADD COLUMN assigned_number text;
CREATE UNIQUE INDEX occupied_room ON bookings(physical_id) WHERE status='in_house';
ALTER TABLE blocks ADD COLUMN physical_id integer REFERENCES physical_rooms;
ALTER TABLE blocks ADD COLUMN reason text NOT NULL DEFAULT '';
CREATE INDEX room_work_dates ON blocks(physical_id,arrival,departure);
ALTER TABLE requests ADD COLUMN turnover_room integer REFERENCES physical_rooms;
CREATE INDEX open_turnover ON requests(turnover_room) WHERE turnover_room IS NOT NULL AND status IN ('open','working');

-- Allocate numbered units for both existing inventory and later increases made in the studio.
-- 'D' is reserved for generated numbers. Historical bills retain their own number snapshot.
CREATE FUNCTION provision_rooms() RETURNS trigger LANGUAGE plpgsql SET search_path=hotel,pg_catalog AS $$
DECLARE unit_id integer;
BEGIN
  FOR i IN 1..((NEW.data->>'units')::int - (SELECT count(*) FROM physical_rooms WHERE room=NEW.id)) LOOP
    unit_id := nextval('physical_rooms_id_seq');
    INSERT INTO physical_rooms(id,room,label) VALUES(unit_id,NEW.id,'D'||unit_id);
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER rooms_stock AFTER INSERT OR UPDATE OF data ON rooms FOR EACH ROW EXECUTE FUNCTION provision_rooms();
UPDATE rooms SET data=data;
-- Older stays have only a room type. Use distinct demo numbers wherever stock exists.
WITH stays AS (
 SELECT id,room,row_number() OVER(PARTITION BY room ORDER BY arrival,created,id) AS slot FROM bookings WHERE status='in_house'
), units AS (
 SELECT id,room,label,row_number() OVER(PARTITION BY room ORDER BY id) AS slot FROM physical_rooms
)
UPDATE bookings b SET physical_id=u.id, assigned_number=u.label FROM stays s JOIN units u USING(room,slot) WHERE b.id=s.id;
ALTER TABLE physical_rooms ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON physical_rooms TO hotel_runtime;
GRANT USAGE ON SEQUENCE physical_rooms_id_seq TO hotel_runtime;
CREATE POLICY physical_access ON physical_rooms FOR ALL USING(duty() IN ('system','owner','manager')) WITH CHECK(duty() IN ('system','owner','manager'));



-- Requests, accepted external reservations and acknowledged stock survive server restarts.
SET LOCAL search_path TO hotel, public;
CREATE TABLE gateway_refunds(
 id text PRIMARY KEY REFERENCES requests(id), payment text UNIQUE NOT NULL REFERENCES payments(id),
 amount integer NOT NULL CHECK(amount>0), bank text NOT NULL, environment text NOT NULL,
 state text NOT NULL, reference text UNIQUE, updated timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE channel_maps(
 provider text NOT NULL, room text NOT NULL REFERENCES rooms(id), property text NOT NULL, remote text NOT NULL,
 PRIMARY KEY(provider,room), UNIQUE(provider,property,remote)
);
CREATE TABLE channel_stays(
 provider text NOT NULL, property text NOT NULL, reference text NOT NULL, revision bigint NOT NULL,
 room text NOT NULL REFERENCES rooms(id), arrival date NOT NULL, departure date NOT NULL,
 units integer NOT NULL CHECK(units>0), cancelled boolean NOT NULL, PRIMARY KEY(provider,property,reference),
 CHECK(departure>arrival)
);
CREATE INDEX channel_inventory ON channel_stays(room,arrival,departure) WHERE NOT cancelled;
CREATE TABLE channel_stock(
 provider text NOT NULL, property text NOT NULL, remote text NOT NULL, mode text NOT NULL, day date NOT NULL,
 units integer NOT NULL, PRIMARY KEY(provider,property,remote,mode,day)
);
CREATE TABLE channel_runs(
 provider text PRIMARY KEY, lease text, until_at timestamptz, last_at timestamptz, message text NOT NULL DEFAULT ''
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['gateway_refunds','channel_maps','channel_stays','channel_stock','channel_runs'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO hotel_runtime',t);
  EXECUTE format('CREATE POLICY service_only ON %I FOR ALL TO hotel_runtime USING (duty()=''system'') WITH CHECK(duty()=''system'')',t);
 END LOOP;
END $$;



-- Run as schema owner in a transaction. The app uses SET LOCAL ROLE per transaction.
SET LOCAL search_path TO hotel, pg_catalog;
REVOKE ALL ON SCHEMA hotel FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA hotel FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA hotel FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA hotel FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hotel FROM %I', r);
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hotel FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA hotel TO hotel_runtime;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE INDEX IF NOT EXISTS challenges_expiry ON challenges(expires);
CREATE INDEX IF NOT EXISTS limits_expiry ON limits(expires);
CREATE INDEX IF NOT EXISTS staff_sessions ON sessions(actor_id) WHERE kind='staff';
CREATE UNIQUE INDEX IF NOT EXISTS unique_invite ON staff(invite_hash) WHERE invite_hash IS NOT NULL;


GRANT hotel_runtime TO hotel_app;

UPDATE hotel.settings SET data=data || '{"online":false,"desk":false,"dining":false}'::jsonb WHERE id='sales';

UPDATE hotel.offers SET data=data || '{"active":false}'::jsonb;

COMMIT;

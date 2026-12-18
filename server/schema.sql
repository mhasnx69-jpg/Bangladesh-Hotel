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

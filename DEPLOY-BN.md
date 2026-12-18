# Hotel Kollol · GitHub, Supabase ও Vercel

অতিথিরা হোমপেজ থেকে রুম খুঁজবেন। স্টাফরা একই ডোমেইনের `/admin` থেকে রুম, রেট, বুকিং, ওয়েবসাইট ও স্টাফের অনুমতি নিয়ন্ত্রণ করবেন। ডেটা থাকবে Supabase PostgreSQL-এর প্রাইভেট `hotel` স্কিমায়। স্টাফের পাসওয়ার্ড, authenticator এবং সেশন এই অ্যাপ পরিচালনা করে। Supabase Auth-এর Users তালিকায় কাউকে যোগ করলে তিনি হোটেলের অ্যাডমিন হবেন না।

## ১. VS Code থেকে GitHub

প্রজেক্টের মূল ফোল্ডারে Node.js 24 ব্যবহার করে PowerShell টার্মিনালে চালান।

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
git status --short -uall
```

ব্রাউজার টেস্টে Chrome লাগে। লোকাল সাইটের জন্য `npm.cmd run dev` চালিয়ে [হোমপেজ](http://127.0.0.1:3000) ও [স্টাফ প্যানেল](http://127.0.0.1:3000/admin) খুলুন। লোকাল ডেটা Supabase-এ স্বয়ংক্রিয়ভাবে যাবে না।

VS Code → Source Control-এ ফাইলগুলো দেখে Stage ও Commit করুন। তারপর Publish Branch বা Publish to GitHub দিয়ে private repository বেছে নিন। শুধু `.env.example` এবং `.env.setup.example` নমুনা হিসেবে পাঠান। `.hotel`, আসল env, ব্যাকআপ, ডেটাবেস ডাম্প, private key বা ব্রাউজার টেস্টের আউটপুট পাঠাবেন না। গোপন মান কখনো কমিট হয়ে থাকলে সেটি বদলান।

## ২. নতুন Supabase প্রজেক্ট

প্রথমে আলাদা পরীক্ষার প্রজেক্টে প্রক্রিয়াটি যাচাই করুন। ডেটাবেসের কাছে Vercel Functions-এর অঞ্চল বেছে নিলে ডেটাবেসে বারবার সংযোগের সময় কমবে।

1. Supabase-এ নতুন ডেটাবেস নিন। `hotel` স্কিমা Data API-এর Exposed schemas তালিকার বাইরে রাখুন। [Supabase RLS নির্দেশিকা](https://supabase.com/docs/guides/database/postgres/row-level-security)
2. অ্যাপের জন্য `hotel_app` নামে একটি সীমিত লগইন তৈরি করুন। Supabase-এর ব্যক্তিগত SQL Editor-এ নিচের উদাহরণের পাসওয়ার্ডের জায়গায় password manager থেকে তৈরি আলাদা দীর্ঘ পাসওয়ার্ড বসান। আসল পাসওয়ার্ডসহ SQL ফাইল রাখবেন না। [Postgres roles](https://supabase.com/docs/guides/database/postgres/roles)

```sql
create role hotel_app login noinherit password 'REPLACE_WITH_RANDOM_UNIQUE_PASSWORD';
```

3. `.env.setup.example` কপি করে `.env.setup.local` বানান। Supabase **Connect → Session pooler** থেকে পোর্ট 5432-এর প্রশাসনিক URL নিয়ে `DATABASE_ADMIN_URL` দিন। `OWNER_EMAIL`-এ প্রথম মালিকের ইমেইল দিন। URL-এ পাসওয়ার্ডের বিশেষ চিহ্ন percent-encode করুন।
4. শুধু একেবারে নতুন ডেটাবেসে নিচের কমান্ড চালান। এটি একটি ট্রানজ্যাকশনে টেবিল, RLS, ০০২–০০৫ মাইগ্রেশন, `hotel_runtime` রোল ও নমুনা ক্যাটালগ তৈরি করে। `hotel_app`-কে সেই রোল ব্যবহারের অনুমতি দেয়। আগে থেকেই `hotel` স্কিমা থাকলে কমান্ড থেমে যায়।

```powershell
npm.cmd run db:init
```

**বিদ্যমান ইনস্টলেশন থাকলে** আগে ব্যাকআপ নিন। ০০৪ পর্যন্ত আপডেট থাকলে স্কিমার মালিক হিসেবে `BEGIN` এবং `COMMIT`-এর মধ্যে [০০৫ মাইগ্রেশন](server/migrations/005-security.sql) ও `grant hotel_runtime to hotel_app` চালান। পুরোনো মাইগ্রেশন পুনরায় চালাবেন না। পুরোনো মালিকের অ্যাকাউন্ট বা `HOTEL_SECRET` বদলাবেন না।

## ৩. Vercel-এর সার্ভার সেটিংস

GitHub repository ইমপোর্ট করে Next.js preset, প্রজেক্টের মূল ফোল্ডার ও `npm run build` ব্যবহার করুন। [Vercel Environment Variables](https://vercel.com/docs/environment-variables)-এ Production-এর জন্য নিচের মান বসান। Preview-তে আলাদা পরীক্ষার ডেটাবেস, আলাদা secret ও নির্দিষ্ট HTTPS origin ব্যবহার করুন। বিল্ড বা স্টার্ট কমান্ডে কখনো `db:init` বা `owner:hosted` যোগ করবেন না।

| নাম | কী দেবেন |
| --- | --- |
| `HOTEL_MODE` | `hosted` |
| `APP_ORIGIN` | যে ডোমেইন দিয়ে সবাই সাইট খুলবে, যেমন `https://hotel.example.com`। শেষে slash, path বা query থাকবে না। অন্য hostname-এ 404 স্বাভাবিক। |
| `DATABASE_URL` | Supabase **Connect → Transaction pooler** থেকে পোর্ট 6543-এর URL নিন। username হবে `hotel_app.PROJECT_REF`। পাসওয়ার্ডটি `hotel_app`-এর। [Supabase pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) |
| `HOTEL_SECRET` | নিচের কমান্ডে নিজের কম্পিউটারে একবার তৈরি করে password manager-এ রাখুন। সব deployment-এ একই মান রাখুন। এটি বদলে ফেললে আগের MFA ও অতিথির পরিচয় আর মিলবে না। |
| `RESEND_API_KEY` | ইমেইল পাঠানোর জন্য সীমিত Resend API key |
| `HOTEL_FROM_EMAIL` | [Resend-এ যাচাই করা ডোমেইনের](https://resend.com/docs/dashboard/domains/introduction) প্রেরক ঠিকানা |
| `DATABASE_CA_CERT` | প্রয়োজনে বিশ্বস্ত root certificate-এর PEM। লাইন বিরতিতে আক্ষরিক `\n` ব্যবহার করা যায়। সার্টিফিকেট যাচাই বন্ধ করবেন না। |

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

`DATABASE_ADMIN_URL`, `OWNER_EMAIL`, Supabase service role key বা লোকাল সেটআপ ফাইল Vercel-এ লাগবে না। গোপন মানের নামে `NEXT_PUBLIC_` ব্যবহার করবেন না। সংযোগের URL-এ অতিরিক্ত query parameter বাদ দিন। `sslmode=require` ও `sslmode=verify-full` গ্রহণ করা হয়, দুটোতেই সার্টিফিকেট যাচাই হয়। [node-postgres TLS](https://node-postgres.com/features/ssl)

লোকাল যাচাইয়ের জন্য `.env.example` কপি করে `.env.hosted.local` বানিয়ে উপরের একই মান দিন। তারপর চালান।

```powershell
npm.cmd run check:hosted
```

এটি read-only ট্রানজ্যাকশনে ডেটাবেস, প্রাইভেট স্কিমা, রোল এবং RLS পরীক্ষা করে। মেইল কনফিগারেশনের উপস্থিতি দেখে। আসল OTP পাঠানো বা পেমেন্ট পরীক্ষা করে না। Vercel-এ Deploy করুন। পরিবেশের মান বদলালে নতুন করে Deploy করুন।

## ৪. প্রথম মালিক ও অ্যাডমিন

সাইটে সঠিক ডোমেইনে `/admin` খোলার পর নিজের প্রাইভেট টার্মিনালে চালান।

```powershell
npm.cmd run owner:hosted
```

**Set up staff access** বেছে ১৫ মিনিটের আমন্ত্রণটি দিন। ইমেইল আগে থেকেই নির্ধারিত থাকবে। নতুন দীর্ঘ, অনন্য পাসওয়ার্ড ও authenticator অ্যাপের ছয় অঙ্কের কোড দিয়ে শেষ করুন। আমন্ত্রণ শেষ হলে সেটআপ সম্পন্ন হওয়ার আগে একই ইমেইলে আবার কমান্ড চালানো যায়। নতুন আমন্ত্রণ আগেরটি বাতিল করে। মালিক নিবন্ধিত হয়ে গেলে এই কমান্ড অ্যাকাউন্ট বদলাতে পারে না।

- স্টাফদের **Staff → Invite a team member** দিয়ে নিজ নিজ কাজের ভূমিকা দিন। মালিকের লগইন ভাগ করবেন না।
- একই অ্যাকাউন্টের নতুন লগইন পুরোনো সেশন বাতিল করে। ২০ মিনিট স্টাফ API-তে কাজ না হলে অথবা ৮ ঘণ্টা পার হলে আবার লগইন লাগে। শেয়ার করা ডেস্ক ছাড়ার আগে Sign out করুন।
- অ্যাপের ব্যর্থ স্টাফ লগইন ও প্রশাসনিক কাজ **Audit**-এ দেখুন। GitHub, Vercel ও Supabase অ্যাকাউন্টেও MFA চালু রাখুন।

## ৫. বিক্রি চালুর আগে

নতুন হোস্টেড ডেটাবেসে নমুনা অফার ও তিনটি বিক্রির সুইচ বন্ধ থাকে। সাইটের প্রকাশিত লেখা ও ছবি তখনও দেখা যেতে পারে। অনুমোদিত ছবি দিয়ে [নমুনা ও রেফারেন্স ছবি](public/images/CREDITS.md) বদলান। মূল ফাইলগুলোও `public/images` থেকে প্রতিস্থাপন করুন। অ্যাডমিনের Gallery থেকে সরালেও সরাসরি ফাইলের URL খোলা যায়।

- **Inventory, Room board, Settings, Content, Website** থেকে রুম সংখ্যা, মূল্য, মেনু, নীতি, ফোন, ছবি ও বাংলা–ইংরেজি লেখা যাচাই করুন।
- **Sales control**-এ প্রয়োজনমতো Website rooms, Front desk ও Dining চালু করুন। অনলাইন বুকিংয়ের জন্য ইমেইল সেটিংস এবং Pay at hotel অথবা চালু পেমেন্ট গেটওয়ে লাগবে। অতিথিকে ইমেইল যাচাই করতে হবে। এক অ্যাকাউন্টে একসঙ্গে সর্বোচ্চ দুটি ১৫ মিনিটের হোল্ড রাখা যায়।
- Vercel Production-এ sandbox checkout অকার্যকর। পেমেন্ট চালু করলে আগে আলাদা পরীক্ষার পরিবেশে SSLCommerz callback, amount ও refund যাচাই করুন। এরপর অনুমোদিত merchant credentials ও `SSLC_ENV=live` দিন। শুধু Pay at hotel রাখলে এই কীগুলো ফাঁকা রাখুন।
- হোস্টেড সাইটে তৃতীয় পক্ষের বিজ্ঞাপনের স্ক্রিপ্ট বন্ধ। নিজস্ব ক্যাম্পেইন লিংক ও রিপোর্ট ব্যবহার করা যায়। মূল প্রজেক্টের সার্চ ইঞ্জিনে ইনডেক্স বন্ধ রাখার সেটিং বহাল আছে।
- পরীক্ষা করুন যে অন্য অতিথির বুকিং দেখা যায় না, OTP পৌঁছায়, ভুল কোডে লগইন হয় না, রুম হোল্ড ও বাতিলের পর স্টক মেলে এবং ব্যাকআপ থেকে আলাদা ডেটাবেসে তথ্য ফেরানো যায়। পরীক্ষা সফল হলে তবেই বাস্তব বুকিং নিন।

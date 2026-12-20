create table if not exists hotel.sales_reports(id text primary key,data jsonb not null default '{}',created_at timestamptz not null default now());
create table if not exists hotel.marketing_campaigns(id text primary key,data jsonb not null default '{}',created_at timestamptz not null default now());
alter table hotel.sales_reports enable row level security;
alter table hotel.marketing_campaigns enable row level security;

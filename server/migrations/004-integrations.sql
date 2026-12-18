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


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

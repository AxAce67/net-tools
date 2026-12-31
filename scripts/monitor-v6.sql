BEGIN;
ALTER TABLE targets DROP CONSTRAINT IF EXISTS targets_minutes_check;
ALTER TABLE targets ADD CONSTRAINT targets_minutes_check CHECK(minutes IN (1,5,15,60));
ALTER TABLE targets ADD COLUMN IF NOT EXISTS group_name text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS repeat_days int NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS browser_ms int;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS status_title text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS status_color text NOT NULL DEFAULT 'blue';
ALTER TABLE access_keys DROP CONSTRAINT IF EXISTS access_keys_email_key;
ALTER TABLE access_keys ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
 ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT 'Default',
 ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'summary';
CREATE UNIQUE INDEX IF NOT EXISTS access_key_ids ON access_keys(id);
CREATE UNIQUE INDEX IF NOT EXISTS access_key_names ON access_keys(email,label);
CREATE TABLE IF NOT EXISTS observations(slot timestamptz PRIMARY KEY, measured timestamptz, data jsonb);
GRANT SELECT,INSERT,UPDATE,DELETE ON observations TO netwatch;
CREATE OR REPLACE FUNCTION monitor_muted(start_at timestamptz, end_at timestamptz, days integer, instant timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(CASE WHEN days IN(1,7) AND instant>=start_at THEN
 mod(extract(epoch from instant-start_at),days*86400)<extract(epoch from end_at-start_at)
 ELSE instant BETWEEN start_at AND end_at END,false)
$$;
CREATE OR REPLACE FUNCTION enqueue_monitor_push() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.kind IN ('down','recovered','reminder') THEN
 INSERT INTO push_queue(device,event) SELECT d.id,NEW.id FROM targets t JOIN push_devices d ON d.email=t.email
 WHERE t.id=NEW.target AND NOT t.paused AND NOT monitor_muted(t.muted_from,t.muted_until,t.repeat_days,now());
 END IF;
 RETURN NEW;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS monitor_identity_v6 ON targets(email,host,
 (coalesce(checks->>'mode','https')),
 (CASE WHEN checks->>'mode'='tcp' THEN checks->>'port'
 WHEN checks->>'mode'='dns' THEN checks->>'record'
 WHEN coalesce(checks->>'mode','https') IN ('https','http','api','websocket') THEN coalesce(checks->>'path','/') ELSE '' END));
DROP INDEX IF EXISTS monitor_identity_v5;
COMMIT;

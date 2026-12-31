BEGIN;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS weekly boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS report_due timestamptz,
 ADD COLUMN IF NOT EXISTS escalation int NOT NULL DEFAULT 0;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS escalated timestamptz;
ALTER TABLE access_keys ADD COLUMN IF NOT EXISTS calls bigint NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS last_used timestamptz;
CREATE TABLE IF NOT EXISTS monitor_admins(email text PRIMARY KEY REFERENCES accounts ON DELETE CASCADE);
GRANT SELECT ON monitor_admins TO netwatch;
CREATE TABLE IF NOT EXISTS login_history(email text REFERENCES accounts ON DELETE CASCADE, at timestamptz DEFAULT now(), device text);
CREATE INDEX IF NOT EXISTS recent_login ON login_history(email,at DESC);
CREATE TABLE IF NOT EXISTS monitor_backup(email text PRIMARY KEY REFERENCES accounts ON DELETE CASCADE, at timestamptz DEFAULT now(), payload text NOT NULL);
CREATE TABLE IF NOT EXISTS monitor_vapid(id int PRIMARY KEY, public_key text NOT NULL, private_key text NOT NULL);
CREATE TABLE IF NOT EXISTS push_devices(id text PRIMARY KEY, email text NOT NULL REFERENCES accounts ON DELETE CASCADE, subscription text NOT NULL, since timestamptz DEFAULT now());
ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS session_digest text REFERENCES sessions(digest) ON DELETE CASCADE;
CREATE TABLE IF NOT EXISTS push_queue(device text REFERENCES push_devices ON DELETE CASCADE,event bigint REFERENCES events ON DELETE CASCADE,attempts int DEFAULT 0,retry timestamptz DEFAULT now(),PRIMARY KEY(device,event));
CREATE INDEX IF NOT EXISTS push_due ON push_queue(retry);
GRANT SELECT,INSERT,UPDATE,DELETE ON login_history,monitor_backup,monitor_vapid,push_devices,push_queue TO netwatch;
CREATE UNIQUE INDEX IF NOT EXISTS monitor_identity_v5 ON targets(email,host,
 (coalesce(checks->>'mode','https')),
 (CASE WHEN checks->>'mode'='tcp' THEN checks->>'port'
 WHEN checks->>'mode'='dns' THEN checks->>'record'
 WHEN coalesce(checks->>'mode','https') IN ('https','http') THEN coalesce(checks->>'path','/') ELSE '' END));
DROP INDEX IF EXISTS monitor_identity;
CREATE OR REPLACE FUNCTION enqueue_monitor_push() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.kind IN ('down','recovered','reminder') THEN
 INSERT INTO push_queue(device,event) SELECT d.id,NEW.id FROM targets t JOIN push_devices d ON d.email=t.email
 WHERE t.id=NEW.target AND NOT t.paused AND NOT coalesce(now() between t.muted_from and t.muted_until,false);
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER queue_monitor_push AFTER INSERT ON events FOR EACH ROW EXECUTE FUNCTION enqueue_monitor_push();
COMMIT;

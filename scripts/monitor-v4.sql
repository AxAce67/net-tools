BEGIN;
CREATE TABLE IF NOT EXISTS invitations (
 owner text REFERENCES accounts ON DELETE CASCADE, email text NOT NULL,
 role text NOT NULL CHECK(role IN ('operator','viewer')), sent timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner,email)
);
CREATE INDEX IF NOT EXISTS invitations_email ON invitations(email);
CREATE TABLE IF NOT EXISTS standby_samples (
 target uuid REFERENCES targets ON DELETE CASCADE, at timestamptz NOT NULL,
 good boolean NOT NULL, ms integer, PRIMARY KEY(target,at)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON invitations,standby_samples TO netwatch;
CREATE UNIQUE INDEX IF NOT EXISTS monitor_identity ON targets(email,host,
 (coalesce(checks->>'mode','https')),
 (CASE WHEN checks->>'mode'='tcp' THEN checks->>'port'
 WHEN coalesce(checks->>'mode','https') IN ('https','http') THEN coalesce(checks->>'path','/') ELSE '' END));
ALTER TABLE targets DROP CONSTRAINT IF EXISTS targets_email_host_key;
COMMIT;

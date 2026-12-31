BEGIN;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS name text DEFAULT '', ADD COLUMN IF NOT EXISTS mfa boolean NOT NULL DEFAULT false;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid(), ADD COLUMN IF NOT EXISTS device text DEFAULT '', ADD COLUMN IF NOT EXISTS pending boolean NOT NULL DEFAULT false;
ALTER TABLE targets ADD COLUMN IF NOT EXISTS label text DEFAULT '', ADD COLUMN IF NOT EXISTS tags text DEFAULT '',
 ADD COLUMN IF NOT EXISTS checks jsonb DEFAULT '{}', ADD COLUMN IF NOT EXISTS muted_from timestamptz, ADD COLUMN IF NOT EXISTS muted_until timestamptz,
 ADD COLUMN IF NOT EXISTS heartbeat text, ADD COLUMN IF NOT EXISTS beat timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS heartbeat_key ON targets(heartbeat);
CREATE TABLE IF NOT EXISTS samples(target uuid REFERENCES targets ON DELETE CASCADE, at timestamptz DEFAULT now(), regions jsonb, ms int, PRIMARY KEY(target,at));
CREATE TABLE IF NOT EXISTS incidents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),target uuid REFERENCES targets ON DELETE CASCADE,started timestamptz DEFAULT now(),ended timestamptz,reason text,assignee text,ack timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS active_incident ON incidents(target) WHERE ended IS NULL;
CREATE TABLE IF NOT EXISTS notes(incident uuid REFERENCES incidents ON DELETE CASCADE,at timestamptz DEFAULT now(),author text,body text,shared boolean DEFAULT false,PRIMARY KEY(incident,at));
CREATE TABLE IF NOT EXISTS members(owner text REFERENCES accounts ON DELETE CASCADE, email text NOT NULL, role text CHECK(role IN ('viewer','operator')),PRIMARY KEY(owner,email));
CREATE TABLE IF NOT EXISTS credentials(id text PRIMARY KEY,email text REFERENCES accounts ON DELETE CASCADE,key bytea,counter bigint,created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS challenges(token text PRIMARY KEY,challenge text, purpose text, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS identities(provider text,subject text,email text REFERENCES accounts ON DELETE CASCADE,PRIMARY KEY(provider,subject), UNIQUE(email,provider));
CREATE TABLE IF NOT EXISTS access_keys(token text PRIMARY KEY,email text REFERENCES accounts ON DELETE CASCADE, created timestamptz DEFAULT now(), UNIQUE(email));
CREATE TABLE IF NOT EXISTS scheduler(id int PRIMARY KEY,at timestamptz);
INSERT INTO incidents(target,reason,started) SELECT id,'HTTPS',coalesce((select max(at) from events where target=t.id and kind='down'),now()) FROM targets t WHERE latest->>'health'='down' ON CONFLICT DO NOTHING;
GRANT SELECT,INSERT,UPDATE,DELETE ON samples,incidents,notes,members,credentials,challenges,identities,access_keys,scheduler TO netwatch;
COMMIT;

BEGIN;
CREATE TABLE accounts(email text PRIMARY KEY, locale text NOT NULL);
CREATE TABLE codes(email text PRIMARY KEY, digest text NOT NULL, issued timestamptz NOT NULL DEFAULT now(), tries int NOT NULL DEFAULT 0);
CREATE TABLE sessions(digest text PRIMARY KEY, email text NOT NULL REFERENCES accounts ON DELETE CASCADE, expires timestamptz NOT NULL);
CREATE INDEX sessions_owner ON sessions(email);
CREATE TABLE targets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL REFERENCES accounts ON DELETE CASCADE,
 host text NOT NULL, minutes int NOT NULL CHECK(minutes IN (5,15,60)), paused boolean NOT NULL DEFAULT false,
 notify boolean NOT NULL DEFAULT true, latest jsonb, due timestamptz NOT NULL DEFAULT now(), lease uuid,
 registration_due timestamptz NOT NULL DEFAULT now(), UNIQUE(email,host)
);
CREATE INDEX scheduled ON targets(due) WHERE NOT paused;
CREATE TABLE daily(target uuid REFERENCES targets ON DELETE CASCADE, date date, total int NOT NULL, good int NOT NULL,
 elapsed bigint NOT NULL, responses int NOT NULL, PRIMARY KEY(target,date));
CREATE TABLE events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,target uuid NOT NULL REFERENCES targets ON DELETE CASCADE,
 at timestamptz NOT NULL DEFAULT now(),kind text NOT NULL, detail text NOT NULL, retry timestamptz, sent timestamptz, attempts int NOT NULL DEFAULT 0);
CREATE INDEX timeline ON events(target,at DESC);
CREATE INDEX outgoing ON events(retry) WHERE retry IS NOT NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON accounts,codes,sessions,targets,daily,events TO netwatch;
COMMIT;

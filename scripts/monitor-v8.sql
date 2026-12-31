BEGIN;
CREATE TABLE IF NOT EXISTS observation_nodes (
  region text PRIMARY KEY CHECK (region IN ('tyo','ams','syd')),
  digest text NOT NULL,
  at timestamptz,
  times jsonb
);
GRANT SELECT (region, digest, at, times), UPDATE (at, times) ON observation_nodes TO netwatch;
COMMIT;

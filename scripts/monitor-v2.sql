BEGIN;
ALTER TABLE targets ADD COLUMN IF NOT EXISTS publication uuid UNIQUE;
CREATE TABLE IF NOT EXISTS endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target uuid NOT NULL REFERENCES targets ON DELETE CASCADE,
  channel text NOT NULL CHECK(channel IN ('discord','webhook')),
  destination text NOT NULL,
  UNIQUE(target,channel)
);
CREATE TABLE IF NOT EXISTS deliveries (
  endpoint uuid REFERENCES endpoints ON DELETE CASCADE,
  event bigint REFERENCES events ON DELETE CASCADE,
  attempts int NOT NULL DEFAULT 0, retry timestamptz DEFAULT now(), sent timestamptz,
  PRIMARY KEY (endpoint,event)
);
CREATE INDEX IF NOT EXISTS hook_due ON deliveries(retry) WHERE retry IS NOT NULL;
CREATE INDEX IF NOT EXISTS hook_history ON deliveries(event);
GRANT SELECT,INSERT,UPDATE,DELETE ON endpoints,deliveries TO netwatch;
COMMIT;

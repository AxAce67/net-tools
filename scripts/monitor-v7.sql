BEGIN;
ALTER TABLE targets ADD COLUMN IF NOT EXISTS policy jsonb NOT NULL DEFAULT '{}',
 ADD COLUMN IF NOT EXISTS upstream uuid REFERENCES targets(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS requested timestamptz;
ALTER TABLE samples ADD COLUMN IF NOT EXISTS outcome boolean, ADD COLUMN IF NOT EXISTS failure text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS suppressed text;
CREATE TABLE IF NOT EXISTS monitor_shifts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner text NOT NULL REFERENCES accounts ON DELETE CASCADE,
 member text NOT NULL REFERENCES accounts ON DELETE CASCADE,starts timestamptz NOT NULL,ends timestamptz NOT NULL,
 CHECK(ends>starts AND ends-starts<=interval '31 days'),
 FOREIGN KEY(owner,member) REFERENCES members(owner,email) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS monitor_audit (
 owner text REFERENCES accounts ON DELETE CASCADE,actor text NOT NULL,at timestamptz NOT NULL DEFAULT now(),
 action text NOT NULL,subject text NOT NULL);
CREATE INDEX IF NOT EXISTS audit_recent ON monitor_audit(owner,at DESC);
GRANT SELECT,INSERT,DELETE ON monitor_audit,monitor_shifts TO netwatch;

CREATE OR REPLACE FUNCTION monitor_suppression(t targets,kind text) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT CASE
 WHEN t.paused THEN 'paused'
 WHEN monitor_muted(t.muted_from,t.muted_until,t.repeat_days,now()) THEN 'maintenance'
 WHEN kind IN ('down','reminder','recovered') AND EXISTS(
 SELECT 1 FROM targets u WHERE u.id=t.upstream AND u.email=t.email AND NOT u.paused
 AND u.latest->>'health'='down' AND (u.latest->>'at')::bigint>extract(epoch from now()-(u.minutes+3)*interval '1 minute')*1000) THEN 'dependency'
 WHEN coalesce((t.policy->>'priority')::int,2)<coalesce((t.policy->>'minimum')::int,1) THEN 'priority'
 WHEN t.policy->>'events'='incidents' AND kind NOT IN ('down','recovered','reminder') THEN 'event'
 WHEN (t.policy->>'start')::int<>(t.policy->>'end')::int AND
 mod(extract(hour from now() at time zone 'UTC')::int-(t.policy->>'start')::int+24,24)>=
 mod((t.policy->>'end')::int-(t.policy->>'start')::int+24,24) THEN 'schedule'
 END
$$;
CREATE OR REPLACE FUNCTION apply_monitor_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT monitor_suppression(t,NEW.kind) INTO NEW.suppressed FROM targets t WHERE t.id=NEW.target;
 IF NEW.suppressed IS NOT NULL THEN NEW.retry=null; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER apply_monitor_rules BEFORE INSERT ON events FOR EACH ROW EXECUTE FUNCTION apply_monitor_rules();
CREATE OR REPLACE TRIGGER queue_monitor_push AFTER INSERT ON events FOR EACH ROW WHEN (NEW.suppressed IS NULL) EXECUTE FUNCTION enqueue_monitor_push();
CREATE OR REPLACE FUNCTION filter_hooks() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM events WHERE id=NEW.event AND suppressed IS NOT NULL) THEN RETURN NULL; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER filter_hooks BEFORE INSERT ON deliveries FOR EACH ROW EXECUTE FUNCTION filter_hooks();

CREATE OR REPLACE FUNCTION audit_target() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item targets; changes text;
BEGIN
 IF TG_OP='DELETE' THEN item=OLD; ELSE item=NEW; END IF;
 IF TG_OP='UPDATE' THEN
 SELECT string_agg(k,',' ORDER BY k) INTO changes FROM unnest(ARRAY['minutes','notify','paused','checks','label','tags','group_name','publication','muted_from','muted_until','repeat_days','heartbeat','policy','upstream','requested']) k WHERE to_jsonb(NEW)->k IS DISTINCT FROM to_jsonb(OLD)->k;
 IF changes IS NULL THEN RETURN NULL; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM accounts WHERE email=item.email) THEN
 INSERT INTO monitor_audit(owner,actor,action,subject) VALUES(item.email,item.email,coalesce(changes,TG_OP),item.host||' · '||coalesce(item.checks->>'mode','https'));
 END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER audit_target AFTER INSERT OR DELETE OR UPDATE OF minutes,notify,paused,checks,label,tags,group_name,publication,muted_from,muted_until,repeat_days,heartbeat,policy,upstream,requested ON targets FOR EACH ROW EXECUTE FUNCTION audit_target();
CREATE OR REPLACE FUNCTION audit_monitor_channel() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item endpoints;
BEGIN
 IF TG_OP='DELETE' THEN item=OLD; ELSE item=NEW; END IF;
 INSERT INTO monitor_audit(owner,actor,action,subject)
 SELECT email,email,lower(TG_OP)||' '||item.channel,host FROM targets WHERE id=item.target;
 RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER audit_monitor_channel AFTER INSERT OR DELETE ON endpoints FOR EACH ROW EXECUTE FUNCTION audit_monitor_channel();
CREATE OR REPLACE FUNCTION audit_monitor_preferences() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.weekly,OLD.escalation,OLD.status_title,OLD.status_color) IS DISTINCT FROM (NEW.weekly,NEW.escalation,NEW.status_title,NEW.status_color) THEN
 INSERT INTO monitor_audit(owner,actor,action,subject) VALUES(NEW.email,NEW.email,'UPDATE',CASE WHEN (OLD.weekly,OLD.escalation) IS DISTINCT FROM (NEW.weekly,NEW.escalation) THEN 'notification preferences' ELSE 'status page' END);
 END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER audit_monitor_preferences AFTER UPDATE OF weekly,escalation,status_title,status_color ON accounts FOR EACH ROW EXECUTE FUNCTION audit_monitor_preferences();
COMMIT;

import { Pool, type PoolClient } from 'pg';
import { createTransport } from 'nodemailer';
import { createHmac } from 'node:crypto';

export function configured() {
  return !!(process.env.MONITOR_URL && process.env.MONITOR_SECRET && process.env.MONITOR_SMTP_PASSWORD && process.env.MONITOR_ORIGIN);
}
let pool: Pool | undefined;
export function db() {
  if (!configured()) throw Error('monitor_unavailable');
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.MONITOR_URL,
      max: 8,
      connectionTimeoutMillis: 5000,
      statement_timeout: 8000,
      idle_in_transaction_session_timeout: 15000,
    });
    pool.on('error', () => console.error('Monitor database disconnected'));
  }
  return pool;
}
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const c = await db().connect();
  try {
    await c.query('begin');
    const value = await fn(c);
    await c.query('commit');
    return value;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}
export const digest = (value: string) => createHmac('sha256', process.env.MONITOR_SECRET!).update(value).digest('hex');
export async function send(to: string, subject: string, text: string, alert = false) {
  const user = 'noreply@net.aki.sh';
  const transport = createTransport({
    host: 'mail.aki.sh',
    port: 465,
    secure: true,
    auth: { user, pass: process.env.MONITOR_SMTP_PASSWORD },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  await transport.sendMail({
    from: { name: alert ? 'net.aki.sh Monitor' : 'net.aki.sh', address: user },
    to,
    subject: '[net.aki.sh] ' + subject,
    text,
  });
}
export const providers = () =>
  ['google', 'github'].filter(
    (p) => process.env['MONITOR_' + p.toUpperCase() + '_ID'] && process.env['MONITOR_' + p.toUpperCase() + '_SECRET'],
  );
export async function dashboard(email: string, token = '', workspace = email) {
  const profile = await db().query(
    `select name,mfa,weekly,escalation,
 array(select json_build_object('at',at,'actor',actor,'subject',subject,'action',action) from monitor_audit where owner=$1 order by at desc limit 100) audit,
 array(select json_build_object('id',id,'member',member,'starts',starts,'ends',ends) from monitor_shifts where owner=$1 and ends>now() order by starts) shifts,
 (select public_key from monitor_vapid where id=1) vapid,
 (select at from monitor_backup where email=$1) backup,
 status_title,status_color,array(select json_build_object('created',created,'last',last_used,'calls',calls,'id',id,'scope',scope,'label',label) from access_keys where email=$1 order by created) usage,
 array(select json_build_object('at',at,'device',device) from login_history where email=$1 and at>now()-interval '90 days' order by at desc limit 10) logins,
 case when exists(select 1 from monitor_admins where email=$1) then json_build_object(
 'accounts',(select count(*) from accounts),'monitors',(select count(*) from targets),'incidents',(select count(*) from incidents where ended is null),
 'overdue',(select count(*) from targets where not paused and due<now()-interval '3 minutes'),'queued',(select count(*) from events where retry is not null and at>now()-interval '1 day')) end admin,
 (select at from scheduler where id=1) worker,
 (select at from scheduler where id=2) standby,
 array(select json_build_object('owner',owner,'role',role,'expires',sent+interval '7 days') from invitations where email=$1 and sent>now()-interval '7 days') invitations,
 array(select json_build_object('email',email,'role',role,'expires',sent+interval '7 days') from invitations where owner=$1 and sent>now()-interval '7 days') outgoing,
 exists(select 1 from access_keys where email=$1) as "apiKey",
 array(select provider from identities where email=$1) linked,
 array(select json_build_object('id',id,'created',created) from credentials where email=$1) keys,
 array(select json_build_object('id',id,'device',device,'expires',expires,'current',digest=$2) from sessions where email=$1 and expires>now() and not pending order by expires desc) devices,
 array(select json_build_object('email',email,'role',role) from members where owner=$1) members,
 array(select json_build_object('owner',owner,'role',role) from members where email=$1) teams
 from accounts where email=$1`,
    [email, digest(token)],
  );
  const role = workspace === email ? 'owner' : profile.rows[0]?.teams.find((t: { owner: string }) => t.owner === workspace)?.role;
  if (!role) return dashboard(email, token, email);

  const { rows } = await db().query(
    `SELECT id,host,minutes,paused,notify,latest,publication,label,policy,upstream,requested,group_name,repeat_days,tags,checks,muted_from,muted_until,heartbeat is not null hasbeat,
 array(select json_build_object('at',at,'good',good,'ms',ms) from standby_samples where target=t.id order by at desc limit 60) as "standbySamples",
 array(select json_build_object('at',at,'regions',regions,'ms',ms) from samples where target=t.id order by at desc limit 60) samples,
 array(select json_build_object('id',i.id,'started',started,'ended',ended,'reason',reason,'escalated',escalated,'ack',ack,'assignee',assignee,
 'notes',array(select json_build_object('body',body,'author',author,'at',at,'shared',shared) from notes where incident=i.id order by at desc limit 50))
 from incidents i where target=t.id order by started desc limit 100) incidents,
 array(select channel from endpoints where target=t.id order by channel) channels,
 coalesce((select json_agg(d order by d.date) from
 (select date,total,good,round(elapsed::numeric/nullif(responses,0))::int ms from daily
 where target=t.id and date >= (now() at time zone 'UTC')::date-89) d),'[]') days,
 coalesce((select json_agg(e order by e.at desc) from
 (select floor(extract(epoch from at)*1000)::bigint as "at",id::text,kind,detail,suppressed,
 coalesce((select json_object_agg(p.channel,case when d.sent is not null then 'sent'
 when d.retry is not null and events.at>now()-interval '1 day' then 'pending' else 'failed' end)
 from deliveries d join endpoints p on p.id=d.endpoint where d.event=events.id),'{}') channels,
 case when sent is not null then 'sent' when retry is not null and at>now()-interval '1 day' then 'pending'
 when attempts>0 then 'failed' else 'off' end delivery
 from events where target=t.id and at>now()-interval '90 days' order by at desc limit 50) e),'[]') events
 FROM targets t WHERE email=$1 order by host`,
    [workspace],
  );
  return { ...profile.rows[0], providers: providers(), email, workspace, role, targets: rows };
}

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
export async function dashboard(email: string) {
  const { rows } = await db().query(
    `SELECT id,host,minutes,paused,notify,latest,publication,
 array(select channel from endpoints where target=t.id order by channel) channels,
 coalesce((select json_agg(d order by d.date) from
 (select date,total,good,round(elapsed::numeric/nullif(responses,0))::int ms from daily
 where target=t.id and date >= (now() at time zone 'UTC')::date-89) d),'[]') days,
 coalesce((select json_agg(e order by e.at desc) from
 (select floor(extract(epoch from at)*1000)::bigint as "at",kind,detail,
 coalesce((select json_object_agg(p.channel,case when d.sent is not null then 'sent'
 when d.retry is not null and events.at>now()-interval '1 day' then 'pending' else 'failed' end)
 from deliveries d join endpoints p on p.id=d.endpoint where d.event=events.id),'{}') channels,
 case when sent is not null then 'sent' when retry is not null and at>now()-interval '1 day' then 'pending'
 when attempts>0 then 'failed' else 'off' end delivery
 from events where target=t.id and at>now()-interval '90 days' order by at desc limit 50) e),'[]') events
 FROM targets t WHERE email=$1 order by host`,
    [email],
  );
  return { email, targets: rows };
}

import * as webpush from 'web-push';
import { request } from 'node:https';
import { seal, unseal } from '../../notifications';
import { pinnedLookup } from '../safeNet';
import { db, send } from './store';

const secret = () => process.env.MONITOR_SECRET!;
export async function initializePush() {
  if ((await db().query('select 1 from monitor_vapid where id=1')).rowCount) return;
  const pair = webpush.generateVAPIDKeys();
  await db().query('insert into monitor_vapid values(1,$1,$2) on conflict do nothing', [
    pair.publicKey,
    seal(pair.privateKey, 'push', secret()),
  ]);
}

export async function deliverPush() {
  const { rows } = await db().query(`with batch as (
 select q.device,q.event,p.subscription,t.host,e.kind,a.locale,v.public_key,v.private_key
 from push_queue q join push_devices p on p.id=q.device join sessions s on s.digest=p.session_digest and s.expires>now() join events e on e.id=q.event
 join targets t on t.id=e.target and p.email=t.email join accounts a on a.email=t.email cross join monitor_vapid v
 where v.id=1 and q.retry<=now() and q.attempts<4 and e.at>now()-interval '1 hour' and not t.paused
 and not monitor_muted(muted_from,muted_until,repeat_days,now())
 order by q.retry limit 6 for update of q skip locked)
 update push_queue q set attempts=attempts+1,retry=now()+interval '2 minutes' from batch b
 where q.device=b.device and q.event=b.event returning b.*`);
  await Promise.allSettled(
    rows.map(async (r) => {
      const sub = JSON.parse(unseal(r.subscription, r.device, secret()));
      const opts = webpush.generateRequestDetails(sub, JSON.stringify({ host: r.host, kind: r.kind, locale: r.locale }), {
        TTL: 600,
        vapidDetails: {
          subject: 'mailto:noreply@net.aki.sh',
          publicKey: r.public_key,
          privateKey: unseal(r.private_key, 'push', secret()),
        },
      });
      const url = new URL(opts.endpoint);
      const lookup = await pinnedLookup(url.hostname);
      const status = await new Promise<number>((resolve, reject) => {
        const req = request(
          url,
          { method: 'POST', headers: opts.headers, agent: false, lookup, signal: AbortSignal.timeout(8000) },
          (res) => {
            res.destroy();
            resolve(res.statusCode || 0);
          },
        );
        req.once('error', reject);
        req.end(opts.body);
      });
      if (status === 404 || status === 410)
        await db().query('delete from push_devices where id=$1 and subscription=$2', [r.device, r.subscription]);
      else if (status >= 200 && status < 300)
        await db().query('delete from push_queue where device=$1 and event=$2', [r.device, r.event]);
    }),
  );
}

export async function escalate() {
  await db().query(`with picked as (
 select i.id,t.id target,i.reason,t.notify from incidents i join targets t on t.id=i.target join accounts a on a.email=t.email
 where i.ack is null and i.ended is null and i.escalated is null and a.escalation>0 and not t.paused
 and not monitor_muted(t.muted_from,t.muted_until,t.repeat_days,now())
 and monitor_suppression(t,'reminder') is null and i.started<=now()-a.escalation*interval '1 minute'
 and (t.notify or exists(select 1 from endpoints where target=t.id) or exists(select 1 from push_devices where email=t.email))
 and not exists(select 1 from events where target=t.id and kind='reminder' and at>now()-interval '15 minutes')
 order by i.started limit 12 for update of i skip locked),
 claimed as (update incidents i set escalated=now() from picked p where i.id=p.id returning p.*),
 reminders as (insert into events(target,kind,detail,retry) select target,'reminder',reason,case when notify then now() end from claimed returning id,target)
 insert into deliveries(endpoint,event) select p.id,e.id from reminders e join endpoints p on p.target=e.target`);
}

export async function weeklyReports(deliver = send) {
  const { rows } = await db()
    .query(`with claim as (select email from accounts where weekly and report_due<=now() order by report_due limit 2 for update skip locked)
 update accounts a set report_due=now()+interval '7 days' from claim c where c.email=a.email returning a.email,a.locale`);
  for (const { email, locale } of rows) {
    const result = await db().query(
      `select t.host,coalesce(t.checks->>'mode','https') mode,sum(d.total) total,sum(d.good) good
  from targets t left join daily d on d.target=t.id and d.date between (now() at time zone 'UTC')::date-7 and (now() at time zone 'UTC')::date-1
  where t.email=$1 group by t.id order by t.host`,
      [email],
    );
    if (!result.rowCount) continue;
    const title = locale === 'ja' ? '週次レポート · 前日までの7日間（UTC）' : 'Uptime · last 7 completed days (UTC)';
    const lines = result.rows.map(
      (t) => t.host + ' · ' + t.mode.toUpperCase() + ' · ' + (Number(t.total) ? ((100 * t.good) / t.total).toFixed(2) + '%' : '—'),
    );
    try {
      await deliver(
        email,
        title,
        [title, ...lines, '', process.env.MONITOR_ORIGIN + '/' + locale + '/monitor#notifications'].join('\n'),
        true,
      );
    } catch {
      await db().query("update accounts set report_due=now()+interval '6 hours' where email=$1 and weekly", [email]);
    }
  }
}

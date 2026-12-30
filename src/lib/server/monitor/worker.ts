import { advance, quorum, reachable, type Snapshot, type Probe } from '@/lib/monitor';
import { askAll } from '../agents';
import { webReply } from '../agentClient';
import { deliverHooks } from './hooks';
import { answer, only } from '../doh';
import { domainRegistration } from '../rdap';
import { db, configured, send, transaction } from './store';

async function https(host: string) {
  const rows = await askAll('/measure/web?monitor=1&host=' + encodeURIComponent(host), 12000, (b) => {
    if (b.monitor !== true) return null;
    if (b.failed === true) return { status: null, ms: null, tls: null };
    const web = webReply(b);
    return web ? { status: web.status, ms: web.ms, tls: Date.parse(web.expires) } : null;
  });
  const regions: Probe[] = rows.map((r) => ({
    region: r.region,
    status: r.status ?? null,
    ms: r.ms ?? null,
    available: !r.error || r.error === 'no_address',
  }));
  const vote = quorum(regions);
  const times = regions.flatMap((r) => (r.ms === null ? [] : [r.ms]));
  const dates = rows.flatMap((r) => (r.tls ? [r.tls] : []));
  return {
    regions,
    ms: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    status: vote === null ? null : (regions.find((r) => r.available && reachable(r.status) === vote)?.status ?? null),
    tls: dates.length ? Math.min(...dates) : null,
  };
}
async function dns(host: string) {
  const records = await Promise.all(
    ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'CAA'].map(async (type) =>
      only(await answer(host, type), type).map((r) => type + ' ' + r.data),
    ),
  );
  return [...new Set(records.flat())].sort().slice(0, 100);
}
async function registration(host: string) {
  const result = await domainRegistration(host);
  if (result?.kind !== 'domain') return null;
  const expiry = result.source === 'rdap' ? result.events.expiration : result.fields.expires;
  return expiry ? Date.parse(expiry) || null : null;
}
type Job = { id: string; lease: string; host: string; latest: Snapshot | null; renew: boolean };
async function check(job: Job) {
  const { host, id, lease } = job;
  const [web, records, domain] = await Promise.all([
    https(host),
    dns(host).catch(() => null),
    job.renew ? registration(host).catch(() => null) : null,
  ]);
  const result = advance(job.latest, { ...web, at: Date.now(), dns: records, domain });
  await transaction(async (c) => {
    const updated = await c.query(
      `update targets set latest=$3,lease=null,due=now()+minutes*interval '1 minute',
 registration_due=case when $4 then now()+interval '1 day' else registration_due end
 where id=$1 and lease=$2 and not paused returning notify`,
      [id, lease, result.latest, job.renew],
    );
    if (!updated.rowCount) return;
    const vote = quorum(web.regions);
    if (vote !== null)
      await c.query(
        `insert into daily values($1,(now() at time zone 'UTC')::date,1,$2,$3,$4)
 on conflict(target,date) do update set total=daily.total+1,good=daily.good+$2,elapsed=daily.elapsed+$3,responses=daily.responses+$4`,
        [id, +vote, web.ms ?? 0, +(web.ms !== null)],
      );
    for (const e of result.events) {
      const { rows } = await c.query(
        `insert into events(target,kind,detail,retry) values($1,$2,$3,case when $4 and
       ($2::text <> 'dns' or not exists(select 1 from events where target=$1 and kind='dns' and (sent is not null or retry is not null) and at>now()-interval '1 hour'))
       then now() end) returning id`,
        [id, e.kind, e.detail, updated.rows[0].notify],
      );
      await c.query(
        `insert into deliveries(endpoint,event) select p.id,$2 from endpoints p where target=$1 and
       ($3::text <> 'dns' or not exists(select 1 from deliveries d join events e on e.id=d.event
        where d.endpoint=p.id and e.kind='dns' and e.at>now()-interval '1 hour'))`,
        [id, rows[0].id, e.kind],
      );
    }
  });
}
async function deliver() {
  const { rows } = await db().query(`with candidate as (
 select e.id,t.host,t.email,a.locale from events e join targets t on e.target=t.id join accounts a on a.email=t.email
 where retry<=now() and notify and not paused and e.at>now()-interval '1 day'
 order by retry limit 4 for update of e skip locked)
 update events e set attempts=attempts+1,retry=now()+interval '2 minutes'
 from candidate c where c.id=e.id returning e.*,c.host,c.email,c.locale`);
  await Promise.all(
    rows.map(async (e) => {
      const ja = e.locale === 'ja';
      const titles: Record<string, string> = ja
        ? { down: 'HTTPS 障害', recovered: 'HTTPS 復旧', dns: 'DNS 変更', tls: '証明書の期限', domain: 'ドメインの期限' }
        : { down: 'HTTPS down', recovered: 'HTTPS recovered', dns: 'DNS changed', tls: 'Certificate expiry', domain: 'Domain expiry' };
      const subject = titles[e.kind] + ' · ' + e.host;
      try {
        await send(
          e.email,
          subject,
          `${subject}\n${e.at.toISOString()}\n${e.detail}\n\n${ja ? '詳細・通知の停止' : 'Details and notification settings'}\n${process.env.MONITOR_ORIGIN}/${e.locale}/monitor`,
          true,
        );
        await db().query('update events set retry=null,sent=now() where id=$1', [e.id]);
      } catch {
        console.error('Monitor notification delivery failed');
        await db().query(
          "update events set retry=case when attempts<5 then now()+attempts*interval '5 minutes' end where id=$1 and retry is not null",
          [e.id],
        );
      }
    }),
  );
}
async function poll() {
  const { rows } = await db().query<Job>(`update targets t set lease=gen_random_uuid(),due=now()+interval '3 minutes'
 where id in (select id from targets where not paused and due<=now() order by due limit 3 for update skip locked)
 returning id,lease,host,latest,registration_due<=now() renew`);
  const checks = await Promise.allSettled(rows.map(check));
  if (checks.some((c) => c.status === 'rejected')) console.error('Monitor check failed');
  await Promise.all([deliver(), deliverHooks()]);
}
async function cleanup() {
  await db().query(`delete from sessions where expires<=now();
 delete from codes where issued<now()-interval '10 minutes';
 delete from daily where date<(now() at time zone 'UTC')::date-89;
 delete from events where at<now()-interval '90 days';
 delete from accounts a where not exists(select 1 from targets where email=a.email) and not exists(select 1 from sessions where email=a.email)`);
}
export function startMonitoring() {
  if (!configured()) return;
  let nextCleanup = 0;
  const run = async () => {
    try {
      if (Date.now() >= nextCleanup) {
        await cleanup();
        nextCleanup = Date.now() + 3600000;
      }
      await poll();
    } catch {
      console.error('Monitor scheduler failed');
    } finally {
      setTimeout(run, 15000).unref();
    }
  };
  setTimeout(run, 3000).unref();
}

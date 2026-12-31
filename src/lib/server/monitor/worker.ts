import { observe } from './observe';
import { initializePush, weeklyReports, deliverPush, escalate } from './dispatch';
import { measure } from './probes';
import { advance, decision, type Checks, quorum, reachable, type Snapshot, type Probe } from '@/lib/monitor';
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
type Job = {
  policy: NonNullable<import('../../monitor').Target['policy']>;
  checks: Checks;
  browser_ms: number | null;
  beat: Date | null;
  minutes: number;
  id: string;
  lease: string;
  host: string;
  latest: Snapshot | null;
  renew: boolean;
};
async function check(job: Job) {
  const { host, id, lease } = job;
  const [web, records, domain] = await Promise.all([
    measure(job, https),
    dns(host).catch(() => null),
    job.renew ? registration(host).catch(() => null) : null,
  ]);
  if (job.checks.mode === 'domain') {
    const expiry = domain ?? job.latest?.domain;
    if (!expiry || (job.renew && !domain)) web.uncertain = true;
    else if (expiry > Date.now()) web.status = 200;
    else web.failure = 'Domain expired';
  }
  const result = advance(
    job.latest,
    { ...web, protocol: job.checks.mode?.toUpperCase(), at: Date.now(), dns: records, domain },
    job.policy,
  );
  await transaction(async (c) => {
    const updated = await c.query(
      `update targets set latest=$3,lease=null,due=now()+minutes*interval '1 minute',
 registration_due=case when $4 then now()+interval '1 day' else registration_due end
 where id=$1 and lease=$2 and not paused returning notify,monitor_muted(muted_from,muted_until,repeat_days,now()) muted`,
      [id, lease, result.latest, job.renew],
    );
    if (!updated.rowCount) return;
    await c.query('insert into samples(target,regions,ms,outcome,failure) values($1,$2,$3,$4,$5)', [
      id,
      JSON.stringify(web.regions ?? null),
      web.ms,
      decision(result.latest),
      web.failure ?? (decision(result.latest) === false ? (web.status ? 'HTTP ' + web.status : job.checks.mode || 'HTTPS') : null),
    ]);
    const vote = decision(result.latest);
    if (vote !== null)
      await c.query(
        `insert into daily values($1,(now() at time zone 'UTC')::date,1,$2,$3,$4)
 on conflict(target,date) do update set total=daily.total+1,good=daily.good+$2,elapsed=daily.elapsed+$3,responses=daily.responses+$4`,
        [id, +vote, web.ms ?? 0, +(web.ms !== null)],
      );
    for (const e of result.events) {
      if (e.kind === 'down')
        await c.query('insert into incidents(target,reason) values($1,$2) on conflict do nothing', [id, e.detail]);
      if (e.kind === 'recovered') await c.query('update incidents set ended=now() where target=$1 and ended is null', [id]);
      const { rows } = await c.query(
        `insert into events(target,kind,detail,retry) values($1,$2,$3,case when $4 and
       ($2::text <> 'dns' or not exists(select 1 from events where target=$1 and kind='dns' and (sent is not null or retry is not null) and at>now()-interval '1 hour'))
       then now() end) returning id`,
        [id, e.kind, e.detail, updated.rows[0].notify && !updated.rows[0].muted],
      );
      if (updated.rows[0].muted) continue;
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
 select e.id,t.host,case when e.kind='reminder' then coalesce((select s.member from monitor_shifts s join members m on m.owner=s.owner and m.email=s.member and m.role='operator' where s.owner=t.email and now()>=s.starts and now()<s.ends order by starts desc limit 1),t.email) else t.email end email,a.locale,t.policy->>'priority' priority from events e join targets t on e.target=t.id join accounts a on a.email=t.email
 where retry<=now() and notify and not paused and not monitor_muted(muted_from,muted_until,repeat_days,now()) and e.at>now()-interval '1 day'
 order by retry limit 4 for update of e skip locked)
 update events e set attempts=attempts+1,retry=now()+interval '2 minutes'
 from candidate c where c.id=e.id returning e.*,c.host,c.email,c.locale,c.priority`);
  await Promise.all(
    rows.map(async (e) => {
      const ja = e.locale === 'ja';
      const titles: Record<string, string> = ja
        ? {
            reminder: '障害の再通知',
            down: '監視障害',
            recovered: '監視復旧',
            dns: 'DNS 変更',
            tls: '証明書の期限',
            domain: 'ドメインの期限',
          }
        : {
            reminder: 'Incident reminder',
            down: 'Monitor down',
            recovered: 'Monitor recovered',
            dns: 'DNS changed',
            tls: 'Certificate expiry',
            domain: 'Domain expiry',
          };
      const subject = (e.priority === '3' ? '[P1] ' : e.priority === '1' ? '[P3] ' : '') + titles[e.kind] + ' · ' + e.host;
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
 where id in (select id from targets where not paused and due<=now() order by due limit 8 for update skip locked)
 returning id,lease,host,policy,checks,beat,browser_ms,minutes,latest,registration_due<=now() renew`);
  const checks = await Promise.allSettled(rows.map(check));
  if (checks.some((c) => c.status === 'rejected')) console.error('Monitor check failed');
  await escalate();
  await Promise.all([deliver(), deliverHooks(), deliverPush()]);
  if (checks.every((c) => c.status === 'fulfilled'))
    await db().query('insert into scheduler values(1,now()) on conflict(id) do update set at=now()');
}
async function cleanup() {
  await initializePush();
  await db()
    .query(`delete from monitor_audit where at<now()-interval '90 days';delete from monitor_shifts where ends<now()-interval '30 days';delete from login_history where at<now()-interval '90 days';
  delete from push_queue where retry<now()-interval '1 day';
  delete from sessions where expires<=now();
 delete from codes where issued<now()-interval '10 minutes';
 delete from daily where date<(now() at time zone 'UTC')::date-89;
 delete from events where at<now()-interval '90 days';
 delete from invitations where sent<now()-interval '7 days';delete from standby_samples where at<now()-interval '30 days';delete from samples where at<now()-interval '30 days'; delete from incidents where ended<now()-interval '90 days'; delete from challenges where created<now()-interval '5 minutes'`);
}
export function startMonitoring(standalone = false) {
  if (!configured()) return;
  let nextCleanup = 0;
  let sendingReport = false;
  const run = async () => {
    try {
      if (Date.now() >= nextCleanup) {
        await cleanup();
        nextCleanup = Date.now() + 3600000;
      }
      await poll();
      void observe().catch(() => console.error('Observation update failed'));
      if (!sendingReport) {
        sendingReport = true;
        void weeklyReports()
          .catch(() => console.error('Weekly reports unavailable'))
          .finally(() => {
            sendingReport = false;
          });
      }
    } catch {
      console.error('Monitor scheduler failed');
    } finally {
      const timer = setTimeout(run, 15000);
      if (!standalone) timer.unref();
    }
  };
  const timer = setTimeout(run, 3000);
  if (!standalone) timer.unref();
}

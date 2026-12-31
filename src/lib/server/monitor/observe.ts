import { askAgent, askAll } from '../agents';
import { pingReply, webReply } from '../agentClient';
import { compareClocks } from '../../measurement';
import { AGENTS } from '../../agents';
import { doh, only, RESOLVERS, type ResolverName } from '../doh';
import { db } from './store';

async function sample() {
  const links = await Promise.all(
    AGENTS.map(async (peer) => {
      const host = new URL(peer.publicUrl).hostname;
      const rows = await askAll('/measure/ping?host=' + host, 18000, pingReply);
      return rows
        .filter((r) => r.region !== peer.region)
        .map((r) => ({ from: r.region, to: peer.region, ms: r.medianMs ?? null, loss: r.lossPct ?? null }));
    }),
  );
  const families = await Promise.all(
    [4, 6].map(async (family) => {
      const rows = await askAll('/measure/ping?host=one.one.one.one&family=' + family, 18000, pingReply);
      return { family, rows: rows.map((r) => ({ region: r.region, ms: r.medianMs ?? null, loss: r.lossPct ?? null })) };
    }),
  );
  const dns = await Promise.all(
    (Object.keys(RESOLVERS) as ResolverName[]).map(async (name) => {
      const start = Date.now();
      const answer = await doh('one.one.one.one', 'A', name).catch(() => null);
      return { name, ms: answer && only(answer, 'A').length ? Date.now() - start : null };
    }),
  );
  const clocks = await askAgent('jp', '/measure/clock', 5500)
    .then(async (r) => compareClocks(r.ok ? await r.json() : {}).peers)
    .catch(() => compareClocks({}).peers);
  const services = await Promise.all(
    ['net.aki.sh', 'www.google.com', 'github.com', 'www.cloudflare.com'].map(async (host) => {
      const rows = await askAll('/measure/web?monitor=1&host=' + host, 12000, (b) =>
        b.monitor === true ? (b.failed ? { ms: null, status: null } : webReply(b)) : null,
      );
      const success = rows.filter((r) => r.status && r.status >= 200 && r.status < 400).length;
      const failed = rows.filter((r) => !r.error && (!r.status || r.status >= 400)).length;
      return { host, success, failed, state: success >= 2 ? 'up' : failed >= 2 ? 'down' : 'unknown' };
    }),
  );
  return { links: links.flat(), dns, clocks, services, families };
}
export type Observation = Awaited<ReturnType<typeof sample>> & { at: string };
export async function observe() {
  const claim = await db().query(
    'insert into observations(slot) values(to_timestamp(floor(extract(epoch from now())/300)*300)) on conflict do nothing returning slot',
  );
  if (!claim.rowCount) return;
  const result = await sample();
  await db().query('update observations set measured=now(),data=$2 where slot=$1', [claim.rows[0].slot, result]);
  await db().query("delete from observations where slot<now()-interval '30 days'");
}

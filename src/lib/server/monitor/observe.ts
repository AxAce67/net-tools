import { askAgent, askAll } from '../agents';
import { pingReply, webReply } from '../agentClient';
import { compareClocks } from '../../measurement';
import { AGENTS } from '../../agents';
import { doh, only, RESOLVERS, type ResolverName } from '../doh';
import { db } from './store';

import { routeOfIp } from '../bgp';
import { supplemental } from './nodes';

async function routing() {
  return Promise.all(
    ['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111'].map(async (ip) => {
      const route = await routeOfIp(ip).catch(() => null);
      return { ip, route: route && { prefix: route.prefix, origins: route.origins.map((r) => r.asn).sort((a, b) => a - b) } };
    }),
  );
}
async function sample(hourly: boolean) {
  const bgp = hourly ? routing() : null;
  const links = await Promise.all(
    AGENTS.map(async (peer) => {
      const host = new URL(peer.publicUrl).hostname;
      const rows = await askAll('/measure/ping?host=' + host, 18000, pingReply);
      return rows
        .filter((r) => r.region !== peer.region)
        .map((r) => ({
          from: r.region,
          to: peer.region,
          ms: r.medianMs ?? null,
          loss: r.lossPct ?? null,
          jitter: r.jitterMs ?? null,
        }));
    }),
  );
  const families = await Promise.all(
    [4, 6].map(async (family) => {
      const rows = await askAll('/measure/ping?host=one.one.one.one&family=' + family, 18000, pingReply);
      return {
        family,
        rows: rows.map((r) => ({ region: r.region, ms: r.medianMs ?? null, loss: r.lossPct ?? null, jitter: r.jitterMs ?? null })),
      };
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
  return { links: links.flat(), dns, clocks, services, families, bgp: await bgp, nodes: await supplemental().catch(() => []) };
}
export type Observation = Awaited<ReturnType<typeof sample>> & { at: string };
export async function observe() {
  const claim = await db().query(
    'insert into observations(slot) values(to_timestamp(floor(extract(epoch from now())/300)*300)) on conflict do nothing returning slot',
  );
  if (!claim.rowCount) return;
  const result = await sample(
    claim.rows[0].slot.getUTCMinutes() === 0 ||
      !(
        await db().query(
          "select 1 from observations where measured>now()-interval '65 minutes' and jsonb_typeof(data->'bgp')='array' limit 1",
        )
      ).rowCount,
  );
  await db().query('update observations set measured=now(),data=$2 where slot=$1', [claim.rows[0].slot, result]);
  await db().query("delete from observations where slot<now()-interval '30 days'");
}

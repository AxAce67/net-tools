import { AGENTS, type Region } from '../agents.ts';
import { agentReply, healthReply, probeRegion } from './agentClient.ts';
import { cached } from './cache.ts';

// Private control plane. Only the jp application is allowed to measure.
const HOSTS: Record<Region, string> = { jp: '100.88.66.32', us: '100.94.118.109', sg: '100.86.185.117' };

export function askAgent(region: Region, path: string, timeoutMs: number) {
  return fetch(`http://${HOSTS[region]}:8091${path}`, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store', redirect: 'error' });
}

const health = (region: Region) => askAgent(region, '/health', 3_000);

export async function askAll<T extends object>(path: string, timeoutMs: number, decode: (body: Record<string, unknown>) => T | null, report?: (value: Partial<T> & {region:Region;error?:string})=>void) {
  return Promise.all(AGENTS.map(async ({ region }): Promise<{ region: Region; error?: string } & Partial<T>> => {
    const ready = await cached(`agent:${region}`, 30_000, () => agentReply(region, () => health(region), healthReply));
    const reply = ready.error ? { error: ready.error } : await agentReply(region, () => askAgent(region, path, timeoutMs), decode);
    const data: Partial<T> = reply.data ?? {};
    const row={ ...data, region, error: reply.error };
    report?.(row);
    return row;
  }));
}

// One fixed, shared check per minute. A healthy control socket alone does
// not tell us whether the application is allowed to run measurements.
export function regionStatus() {
  return cached('agent:status', 60_000, async () => {
    const results = await Promise.all(AGENTS.map(({ region, publicUrl }) => probeRegion(
      region,
      () => fetch(`${publicUrl}/ping`, { signal: AbortSignal.timeout(5_000), cache: 'no-store', redirect: 'error' }),
      () => health(region),
      () => askAgent(region, '/measure/dns?name=one.one.one.one&type=A', 12_000),
    )));
    const ready = results.filter((r) => r.measurement?.ok).length;
    const state = !ready ? 'unavailable' : results.every((r) => r.publicPing.ok && r.measurement?.ok) ? 'ok' : 'degraded';
    return { state, checkedAt: new Date().toISOString(), ready, results };
  });
}

export type RegionStatus = Awaited<ReturnType<typeof regionStatus>>;

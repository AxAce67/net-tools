import type { Region } from '@/lib/agents';
import { txtValue } from './dns';
import { assertPublic } from './safeNet';

// Globalping: a public network of measuring probes run by volunteers and
// companies. It is asked by this server, so it learns what is measured but not
// who asked. Without an account it allows 250 tests an hour, one per place.

const API = 'https://api.globalping.io/v1/measurements';
const POLL_MS = 700;

export type Place = { country: string; state?: string; city?: string };
export type Probe = { country: string; city: string; network: string };
export type Test = {
  probe: Probe;
  result: {
    status: string;
    resolvedAddress?: string | null;
    stats?: { avg: number | null; rcv: number; total: number };
    timings?: { rtt: number }[];
    hops?: { resolvedAddress: string | null; stats: { min: number; avg: number; max: number; loss: number; rcv: number } }[];
    statusCode?: number | null;
    answers?: { type: string; value: string; ttl: number }[];
  };
};

export async function globalping(type: 'ping' | 'dns' | 'mtr', target: string, locations: Place[], measurementOptions: object, longestMs = 30_000): Promise<Test[]> {
  const created = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, target, locations, measurementOptions }),
    signal: AbortSignal.timeout(10_000),
  });
  if (created.status === 429) throw new Error('world_busy');
  if (!created.ok) throw new Error('lookup_failed');
  const { id } = (await created.json()) as { id: string };
  const end = Date.now() + longestMs;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const response = await fetch(`${API}/${id}`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error('lookup_failed');
    const body = (await response.json()) as { status: string; results: Test[] };
    // A probe that never reports back must not hold up the others.
    if (body.status !== 'in-progress' || Date.now() > end) return body.results;
  }
}

/** The records of `type` in an answer, worded as our own servers word them. */
export const recordsOf = ({ result }: Test, type: string) =>
  (result.answers ?? [])
    .filter((a) => a.type === type)
    .map((a) => (type === 'TXT' ? txtValue(a.value) : a.value.toLowerCase().replace(/\.$/, '')))
    .sort();

/** 3 is "no such name": an answer. Anything else but 0 is a resolver that could not find out. */
export const dnsFailed = ({ result }: Test) => result.status !== 'finished' || (result.statusCode !== 0 && result.statusCode !== 3);

// ---------------------------------------------------------------- standing in for our own servers

/** The cities our own servers are in. */
const CITIES: Record<Region, Place> = { jp: { country: 'JP', city: 'Osaka' }, us: { country: 'US', city: 'Phoenix' }, sg: { country: 'SG', city: 'Singapore' } };

// Leaves most of the 250 for the visitors who ask for the whole world.
const HOURLY = 90;
let times: number[] = [];

async function oneTest(type: 'ping' | 'dns' | 'mtr', region: Region, host: string, options: object): Promise<Test> {
  const now = Date.now();
  times = times.filter((at) => now - at < 3600_000);
  if (times.length >= HOURLY) throw new Error('world_busy');
  times.push(now);
  const [test] = await globalping(type, host, [CITIES[region]], options, 25_000);
  if (test?.result.status !== 'finished') throw new Error('measure_failed');
  return test;
}

const version = (family: string | null) => (family === '4' || family === '6' ? { ipVersion: Number(family) } : {});

export async function pingFrom(region: Region, host: string, family: string | null) {
  await assertPublic(host);
  const { probe, result } = await oneTest('ping', region, host, { packets: 4, ...version(family) });
  return { via: probe.network, address: result.resolvedAddress ?? host, sent: result.stats?.total ?? 0, received: result.stats?.rcv ?? 0, times: (result.timings ?? []).map((t) => t.rtt) };
}

export async function routeFrom(region: Region, host: string, family: string | null) {
  await assertPublic(host);
  const { probe, result } = await oneTest('mtr', region, host, { packets: 3, ...version(family) });
  const hubs = (result.hops ?? []).map(({ resolvedAddress, stats }, i) => ({ hop: i + 1, host: resolvedAddress, loss: stats.rcv ? stats.loss : 100, avg: stats.avg, best: stats.min, worst: stats.max }));
  return { via: probe.network, address: result.resolvedAddress ?? host, hubs };
}

export async function dnsFrom(region: Region, name: string, type: string) {
  const test = await oneTest('dns', region, name, { query: { type } });
  if (dnsFailed(test)) throw new Error('measure_failed');
  return { via: test.probe.network, values: recordsOf(test, type), ttl: test.result.answers?.find((a) => a.type === type)?.ttl ?? null };
}

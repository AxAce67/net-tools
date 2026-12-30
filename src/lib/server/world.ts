import { txtValue } from './dns';
import { assertPublic } from './safeNet';

// Ping and DNS from about twenty countries, by Globalping: a public network of
// probes run by volunteers and companies. It is asked by this server, so it
// learns what is measured but not who asked. Without an account it allows 250
// tests an hour, one per place, so this runs only when a visitor presses the button.

const API = 'https://api.globalping.io/v1/measurements';
const PLACES: { country: string; state?: string }[] = [
  ...['JP', 'KR', 'TW', 'HK', 'SG', 'IN', 'AU', 'AE', 'TR', 'ZA', 'DE', 'GB', 'FR', 'SE', 'PL'].map((country) => ({ country })),
  { country: 'US', state: 'CA' },
  { country: 'US', state: 'NY' },
  ...['CA', 'BR', 'CL'].map((country) => ({ country })),
];
const POLL_MS = 700;
const LONGEST_MS = 30_000;

type Probe = { country: string; city: string; network: string; latitude?: number; longitude?: number };
type Test = {
  probe: Probe;
  result: {
    status: string;
    stats?: { avg: number | null; rcv: number };
    statusCode?: number | null;
    answers?: { type: string; value: string }[];
  };
};

async function measure(type: 'ping' | 'dns', target: string, measurementOptions: object): Promise<Test[]> {
  const created = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, target, locations: PLACES, measurementOptions }),
    signal: AbortSignal.timeout(10_000),
  });
  if (created.status === 429) throw new Error('world_busy');
  if (!created.ok) throw new Error('lookup_failed');
  const { id } = (await created.json()) as { id: string };
  const end = Date.now() + LONGEST_MS;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const response = await fetch(`${API}/${id}`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error('lookup_failed');
    const body = (await response.json()) as { status: string; results: Test[] };
    // A probe that never reports back must not hold up the others.
    if (body.status !== 'in-progress' || Date.now() > end) return body.results;
  }
}

const placeOf = ({ country, city, network, latitude, longitude }: Probe) => ({
  country, city, network,
  point: typeof latitude === 'number' && Math.abs(latitude) <= 90 && typeof longitude === 'number' && Math.abs(longitude) <= 180
    ? { lat: latitude, lon: longitude } : null,
});

/** `ms` is null when nothing came back; `failed` when the place could not measure at all. */
export async function pingWorld(host: string, version: 4 | 6 | null) {
  await assertPublic(host);
  const tests = await measure('ping', host, { packets: 3, ...(version ? { ipVersion: version } : {}) });
  return {
    kind: 'ping' as const,
    results: tests.map(({ probe, result }) => ({ ...placeOf(probe), failed: result.status !== 'finished', ms: result.stats?.rcv ? result.stats.avg : null })),
  };
}

/** Each place asks the DNS server it normally uses. */
export async function dnsWorld(name: string, type: string) {
  const tests = await measure('dns', name, { query: { type } });
  return {
    kind: 'dns' as const,
    results: tests.map(({ probe, result }) => ({
      ...placeOf(probe),
      // 3 is "no such name": an answer. Anything else but 0 is a resolver that could not find out.
      failed: result.status !== 'finished' || (result.statusCode !== 0 && result.statusCode !== 3),
      values: (result.answers ?? [])
        .filter((a) => a.type === type)
        .map((a) => (type === 'TXT' ? txtValue(a.value) : a.value.toLowerCase().replace(/\.$/, '')))
        .sort(),
    })),
  };
}

export type WorldPing = Awaited<ReturnType<typeof pingWorld>>;
export type WorldDns = Awaited<ReturnType<typeof dnsWorld>>;

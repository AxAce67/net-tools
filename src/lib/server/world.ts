import { dnsFailed, globalping, recordsOf, type Place, type Probe } from './globalping';
import { assertPublic } from './safeNet';

// Ping and DNS from about twenty countries, by Globalping. Its hourly
// allowance is small, so this runs only when a visitor presses the button.

const PLACES: Place[] = [
  ...['JP', 'KR', 'TW', 'HK', 'SG', 'IN', 'AU', 'AE', 'TR', 'ZA', 'DE', 'GB', 'FR', 'SE', 'PL'].map((country) => ({ country })),
  { country: 'US', state: 'CA' },
  { country: 'US', state: 'NY' },
  ...['CA', 'BR', 'CL'].map((country) => ({ country })),
];

const placeOf = ({ country, city, network }: Probe) => ({ country, city, network });

/** `ms` is null when nothing came back; `failed` when the place could not measure at all. */
export async function pingWorld(host: string, version: 4 | 6 | null) {
  await assertPublic(host);
  const tests = await globalping('ping', host, PLACES, { packets: 3, ...(version ? { ipVersion: version } : {}) });
  return {
    kind: 'ping' as const,
    results: tests.map(({ probe, result }) => ({ ...placeOf(probe), failed: result.status !== 'finished', ms: result.stats?.rcv ? result.stats.avg : null })),
  };
}

/** Each place asks the DNS server it normally uses. */
export async function dnsWorld(name: string, type: string) {
  const tests = await globalping('dns', name, PLACES, { query: { type } });
  return { kind: 'dns' as const, results: tests.map((test) => ({ ...placeOf(test.probe), failed: dnsFailed(test), values: recordsOf(test, type) })) };
}

export type WorldPing = Awaited<ReturnType<typeof pingWorld>>;
export type WorldDns = Awaited<ReturnType<typeof dnsWorld>>;

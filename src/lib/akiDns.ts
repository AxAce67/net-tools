import type { Region } from './agents';
import type { IpInfo } from './server/lookup';

// The public resolver dns.aki.sh: three AdGuard Home servers. They send lookups under leak.net.aki.sh
// straight to our leak name server, so the DNS leak test sees these addresses
// when the browser uses dns.aki.sh.

export const AKI_DNS_SITES = [
  { site: 'jp', ips: ['161.33.7.70', '2603:c023:1b:e800:0:4587:52d0:4a3f'] },
  { site: 'sg', ips: ['213.35.115.9', '2603:c024:451e:ba00:0:e37e:292b:bad2'] },
  { site: 'us', ips: ['129.153.194.137', '2603:c020:27:cf00:0:44ce:719b:43e9'] },
] as const;

export function akiDnsSite(ip: string): Region | null {
  const lower = ip.toLowerCase();
  return AKI_DNS_SITES.find((s) => (s.ips as readonly string[]).includes(lower))?.site ?? null;
}

/** A resolver that looked up our test names; only `ip` is certain. */
export type LeakResolver = Pick<IpInfo, 'ip'> & Partial<IpInfo> & { count: number };

/**
 * Look up a few random names under leak.net.aki.sh and return who asked our
 * name server for them: the resolvers this device really uses. (The requests
 * themselves fail; only the DNS lookups matter.) Null when the check failed.
 */
export async function leakResolvers(): Promise<LeakResolver[] | null> {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  await Promise.all(
    Array.from({ length: 6 }, (_, n) =>
      fetch(`https://${id}-${n}.leak.net.aki.sh/`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(4_000) }).catch(() => {}),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  try {
    const leak = (await fetch(`/api/dnsleak?id=${id}`, { cache: 'no-store' }).then((r) => r.json())) as { resolvers?: LeakResolver[] };
    return leak.resolvers ?? null;
  } catch {
    return null;
  }
}

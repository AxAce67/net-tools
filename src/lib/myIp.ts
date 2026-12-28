import type { ClientIp } from './server/clientIp';
import type { IpInfo } from './server/lookup';

/** What /api/ip answers: everything about the visitor's address, or only its family when the address is hidden. */
export type MyIp = (IpInfo | ({ ip: null; family: 4 | 6 | null } & Partial<Omit<IpInfo, 'ip' | 'family'>>)) & { source: ClientIp['source']; serverTime: number };

// DNS-only hosts that each have one address family (see src/proxy.ts).
export const IPV4_URL = 'https://ipv4.net.aki.sh/api/ip';
export const IPV6_URL = 'https://ipv6.net.aki.sh/api/ip';

/** Ask this site (or one of the hosts above) which address the browser comes from. */
export async function fetchMyIp(url = '/api/ip'): Promise<MyIp> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6_000) });
  if (!response.ok) throw new Error(`http_${response.status}`);
  return response.json();
}

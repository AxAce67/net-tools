import { parseAddress } from './ip';
import type { ClientIp } from './server/clientIp';
import type { IpInfo } from './server/lookup';

/** What /api/ip answers: everything about the visitor's address, or only its family when the address is hidden. */
export type MyIp = (IpInfo | ({ ip: string | null; family: 4 | 6 | null } & Partial<Omit<IpInfo, 'ip' | 'family'>>)) & { source: ClientIp['source']; serverTime: number };

// DNS-only hosts that each have one address family (see src/proxy.ts).
export const IPV4_URL = 'https://ipv4.net.aki.sh/api/ip';
export const IPV6_URL = 'https://ipv6.net.aki.sh/api/ip';

/** Ask this site (or one of the hosts above) which address the browser comes from. */
export async function fetchMyIp(url = '/api/ip'): Promise<MyIp> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6_000) });
  if (!response.ok) throw new Error(`http_${response.status}`);
  const data: MyIp = await response.json();
  return data.source === 'hidden' ? { ...data, ip: await ipv6FromCloudflare() } : data;
}

/**
 * Our server cannot see who connects over IPv6 (Docker's proxy on jp hides it),
 * so the browser asks Cloudflare, whose icanhazip.com has a host with IPv6 only.
 */
async function ipv6FromCloudflare(): Promise<string | null> {
  try {
    const response = await fetch('https://ipv6.icanhazip.com/', { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(4_000) });
    const text = (await response.text()).trim();
    return response.ok && parseAddress(text)?.family === 6 ? text : null;
  } catch {
    return null;
  }
}

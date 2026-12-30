import { formatAddress, parseCidr, maskOf } from './ip.ts';
import type { DohResult } from './server/doh.ts';

export function routeInput(raw: string, origin: string) {
  const cidr = parseCidr(raw.trim());
  if (!cidr) return null;
  const { address, prefix } = cidr;
  const ip = formatAddress(address);
  if (!raw.includes('/')) return origin.trim() ? null : { mode: 'ip' as const, ip };
  const asn = Number(/^(?:AS)?([0-9]{1,10})$/i.exec(origin.trim())?.[1]);
  if (!asn || asn >= 2 ** 32 || (address.value & maskOf(address.family, prefix)) !== address.value) return null;
  return { mode: 'prefix' as const, prefix: ip + '/' + prefix, asn };
}

export function dnsState(
  reply: DohResult | null,
  unchecked: DohResult | null,
): 'missing' | 'suspect' | 'unknown' | 'validated' | 'unverified' {
  if (reply?.status === 3) return 'missing';
  if (reply?.status === 2 && unchecked?.status === 0) return 'suspect';
  if (reply?.status !== 0) return 'unknown';
  return reply.ad ? 'validated' : 'unverified';
}

export function zoneNames(domain: string) {
  const labels = domain.split('.');
  return ['.', ...labels.map((_, i) => labels.slice(i).join('.')).reverse()];
}

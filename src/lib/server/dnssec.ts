import { dnsState, zoneNames } from '../trust';
import { doh, only, rcodeName, type DohResult } from './doh';
import { cached } from './cache';

function inspect(name: string, type: string) {
  return cached('chain:' + name + ':' + type, 60000, () => doh(name, type, 'google')).catch(() => null);
}
function records(name: string, reply: DohResult | null, type: string) {
  return reply?.status === 0
    ? only(reply, type)
        .filter((row) => row.name.toLowerCase() === (name === '.' ? '' : name))
        .map((row) => row.data)
    : null;
}
async function delegation(name: string) {
  const [keys, ds, soa] = await Promise.all([
    inspect(name, 'DNSKEY'),
    name === '.' ? null : inspect(name, 'DS'),
    inspect(name, 'SOA'),
  ]);
  const dnskeys = records(name, keys, 'DNSKEY');
  const digests = records(name, ds, 'DS');
  if (
    name !== '.' &&
    soa?.status === 0 &&
    !records(name, soa, 'SOA')?.length &&
    !dnskeys?.length &&
    !digests?.length &&
    keys?.status === 0 &&
    ds?.status === 0
  )
    return null;
  return { name, missing: soa?.status === 3, dnskeys, digests, keyAD: keys?.ad ?? false, dsAD: ds?.ad ?? false };
}
export async function dnssec(domain: string) {
  const [response, chain] = await Promise.all([inspect(domain, 'A'), Promise.all(zoneNames(domain).map(delegation))]);
  const unchecked = response?.status === 2 ? await doh(domain, 'A', 'google', true).catch(() => null) : null;
  return {
    kind: 'dnssec' as const,
    domain,
    status: dnsState(response, unchecked),
    rcode: response ? rcodeName(response.status) : null,
    chain: chain.filter((row) => row !== null),
  };
}
export type Chain = Awaited<ReturnType<typeof dnssec>>;

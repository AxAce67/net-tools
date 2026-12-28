import { reverseLabels, type Address } from '@/lib/ip';
import { addressesOf, authoritative, doh, hostsOf, nameState, only, rcodeName, RECORD_TYPES, RESOLVERS, txtValue, zoneOf, type ResolverName } from './dns';

// The DNS tool: every common record of a domain, whether it is signed, and
// whether resolvers and the domain's own servers agree on its addresses.

export async function checkPtr(address: Address) {
  const name = `${reverseLabels(address)}.${address.family === 4 ? 'in-addr' : 'ip6'}.arpa`;
  const result = await doh(name, 'PTR');
  return { kind: 'ip' as const, name, status: rcodeName(result.status), ptr: only(result, 'PTR') };
}

async function compareResolver(domain: string, resolver: ResolverName): Promise<{ resolver: ResolverName; a: string[]; aaaa: string[]; error?: string }> {
  try {
    const [a, aaaa] = await Promise.all([addressesOf(domain, 'A', resolver), addressesOf(domain, 'AAAA', resolver)]);
    return { resolver, a: a.sort(), aaaa: aaaa.sort() };
  } catch {
    return { resolver, a: [], aaaa: [], error: 'failed' };
  }
}

export async function checkDns(domain: string) {
  const results = await Promise.all(RECORD_TYPES.map((type) => doh(domain, type).catch(() => null)));
  // TXT arrives quoted (and maybe split into several strings); show the joined value.
  const records = Object.fromEntries(
    RECORD_TYPES.map((type, i) => [type, results[i] && only(results[i], type).map((a) => (type === 'TXT' ? { ...a, data: txtValue(a.data) } : a))]),
  );

  const zone = await zoneOf(domain);
  const [ds, nameServers] = await Promise.all([doh(zone, 'DS'), hostsOf(zone, 'NS').catch(() => [])]);
  const status = rcodeName(results.find(Boolean)?.status ?? -1);
  const [compare, own] = await Promise.all([
    Promise.all((Object.keys(RESOLVERS) as ResolverName[]).map((resolver) => compareResolver(domain, resolver))),
    authoritative(domain, nameServers),
  ]);

  return {
    kind: 'domain' as const,
    domain,
    status,
    records,
    dnssec: { validated: Boolean(results[0]?.ad), signed: only(ds, 'DS').length > 0, broken: status === 'SERVFAIL' && (await nameState(domain)) === 'dnssec_broken', zone },
    compare,
    authoritative: own,
  };
}

export type DnsData = Awaited<ReturnType<typeof checkPtr>> | Awaited<ReturnType<typeof checkDns>>;

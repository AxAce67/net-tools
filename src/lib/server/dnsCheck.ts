import { reverseLabels, type Address } from '@/lib/ip';
import { delegationPath } from './delegation';
import { queryTcp } from './dnsTcp';
import { resolvePublic } from './safeNet';
import { withTimeout } from './timeout';
import { addressesOf, authoritative, zoneOf } from './dns';
import { doh, only, rcodeName, recordSet, requireAnswer, RESOLVERS, withoutDot, type DohResult, type ResolverName } from './doh';

export async function checkPtr(address: Address) {
  const name = `${reverseLabels(address)}.${address.family === 4 ? 'in-addr' : 'ip6'}.arpa`;
  const result = requireAnswer(await doh(name, 'PTR'));
  return { kind: 'ip' as const, name, status: rcodeName(result.status), ptr: only(result, 'PTR') };
}

async function compareResolver(domain: string, resolver: ResolverName, records: Awaited<ReturnType<typeof recordSet>>['records']) {
  try {
    // Use the exact responses shown in the table, even on rotating records.
    const addresses = async (type: 'A' | 'AAAA') => {
      if (resolver !== 'cloudflare') return addressesOf(domain, type, resolver);
      const answers = records[type];
      if (!answers) throw new Error('dns_failed');
      return answers.map((a) => a.data);
    };
    const [a, aaaa] = await Promise.all([addresses('A'), addresses('AAAA')]);
    return { resolver, a: a.sort(), aaaa: aaaa.sort() };
  } catch {
    return { resolver, a: [], aaaa: [], error: 'failed' };
  }
}

export async function checkDns(domain: string) {
  // Zone discovery and the record table often ask the same SOA, NS and DS.
  const replies = new Map<string, Promise<DohResult>>();
  function query(name: string, type: string) {
    const key = `${name}:${type}`;
    const reply = replies.get(key) ?? doh(name, type);
    replies.set(key, reply);
    return reply;
  }
  const checked = (name: string, type: string) => query(name, type).then(requireAnswer);
  const [{ records, statuses, validated }, zone] = await Promise.all([
    recordSet(domain, query),
    zoneOf(domain, checked).catch(() => null),
  ]);
  const status = statuses.A;
  const [compare, own, signed, broken, delegation] = await Promise.all([
    Promise.all((Object.keys(RESOLVERS) as ResolverName[]).map((resolver) => compareResolver(domain, resolver, records))),
    zone ? checked(zone, 'NS').then((ns) => authoritative(domain, only(ns, 'NS').map((a) => withoutDot(a.data).toLowerCase()))).catch(() => []) : [],
    zone ? checked(zone, 'DS').then((ds) => only(ds, 'DS').length > 0).catch(() => null) : null,
    status === 'SERVFAIL' && doh(domain, 'A', 'cloudflare', true).then((reply) => reply.status === 0).catch(() => false),
    delegationPath(zone ?? domain, query, async (server, child) => {
      const [ip] = await withTimeout(resolvePublic(server), 1_500);
      return queryTcp(ip.address, child, 'NS', 2_500);
    }),
  ]);

  return { kind: 'domain' as const, domain, status, statuses, records, delegation, dnssec: { validated, signed, broken, zone }, compare, authoritative: own };
}

export type DnsData = Awaited<ReturnType<typeof checkPtr>> | Awaited<ReturnType<typeof checkDns>>;

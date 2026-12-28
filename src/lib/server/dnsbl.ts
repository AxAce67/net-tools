import { Resolver } from 'node:dns/promises';
import { parseAddress, reverseLabels, type Address } from '@/lib/ip';
import { withTimeout } from './guard';
import { addressesOf } from './dns';

// DNS blocklists: an address or domain is listed when <reversed-ip or domain>.<list>
// resolves to a 127.x address. The lists refuse queries relayed by public or
// cloud-shared resolvers, and jp cannot reach most DNS servers over UDP, so
// the queries go to a private unbound on us-server over Tailscale
// (DNSBL_RESOLVER, set in the Dockerfile); without it, the system resolver.

const resolver = new Resolver({ timeout: 4_000, tries: 2 });
if (process.env.DNSBL_RESOLVER) resolver.setServers(process.env.DNSBL_RESOLVER.split(','));

const IP_LISTS = [
  { zone: 'zen.spamhaus.org', name: 'Spamhaus ZEN', v6: true },
  { zone: 'bl.spamcop.net', name: 'SpamCop', v6: false },
  { zone: 'psbl.surriel.com', name: 'PSBL', v6: false },
  { zone: 'dnsbl.dronebl.org', name: 'DroneBL', v6: true },
  { zone: 'bl.mailspike.net', name: 'Mailspike', v6: false },
  { zone: 'ix.dnsbl.manitu.net', name: 'NiX Spam', v6: false },
  { zone: 'all.s5h.net', name: 's5h', v6: false },
  { zone: 'dnsbl-1.uceprotect.net', name: 'UCEPROTECT L1', v6: false },
  { zone: 'spam.dnsbl.anonmails.de', name: 'anonmails', v6: false },
];
const DOMAIN_LISTS = [
  { zone: 'dbl.spamhaus.org', name: 'Spamhaus DBL' },
  { zone: 'multi.surbl.org', name: 'SURBL' },
];

type ListResult = { list: string; zone: string; status: 'listed' | 'clean' | 'unavailable'; codes: string[]; reason: string | null };

async function check(name: string, list: { zone: string; name: string }): Promise<ListResult> {
  const fqdn = `${name}.${list.zone}`;
  try {
    const codes = await withTimeout(resolver.resolve4(fqdn), 9_000);
    // 127.255.255.x (Spamhaus) and 127.0.1.255 mean "query refused / not allowed", not "listed".
    const refused = codes.every((c) => c.startsWith('127.255.255.') || c === '127.0.1.255');
    if (refused) return { list: list.name, zone: list.zone, status: 'unavailable', codes, reason: null };
    const reason = (await withTimeout(resolver.resolveTxt(fqdn), 5_000).catch(() => []))[0]?.join('') ?? null;
    return { list: list.name, zone: list.zone, status: 'listed', codes, reason };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return { list: list.name, zone: list.zone, status: code === 'ENOTFOUND' || code === 'ENODATA' ? 'clean' : 'unavailable', codes: [], reason: null };
  }
}

export async function checkIp(address: Address, ip: string) {
  const name = reverseLabels(address);
  const lists = IP_LISTS.filter((l) => address.family === 4 || l.v6);
  return { ip, results: await Promise.all(lists.map((list) => check(name, list))) };
}

/** The domain itself on the domain lists, and its first IPv4 address on the IP lists. */
export async function checkDomain(domain: string) {
  const [results, [ip]] = await Promise.all([Promise.all(DOMAIN_LISTS.map((list) => check(domain, list))), addressesOf(domain, 'A').catch(() => [])]);
  const address = ip ? parseAddress(ip) : null;
  return { domain: { domain, results }, ip: address ? await checkIp(address, ip) : null };
}

export type BlacklistData = ({ kind: 'ip' } & { ip: Awaited<ReturnType<typeof checkIp>> }) | ({ kind: 'domain' } & Awaited<ReturnType<typeof checkDomain>>);

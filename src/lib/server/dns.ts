import { exists } from '@/lib/dnsProof';
import { withTimeout } from './guard';
import { queryTcp } from './dnsTcp';
import { resolvePublic } from './safeNet';

// DNS lookups go to public resolvers over DNS-over-HTTPS (JSON API), which
// also report whether the answer was DNSSEC-validated (the AD flag). For
// comparison the same A/AAAA question is asked of three resolvers and of the
// domain's own authoritative servers.

export const RESOLVERS = {
  cloudflare: 'https://cloudflare-dns.com/dns-query',
  google: 'https://dns.google/resolve',
  // Quad9 dropped its JSON API in 2026; NextDNS (no filtering without a profile) still has it.
  nextdns: 'https://dns.nextdns.io/dns-query',
} as const;
export type ResolverName = keyof typeof RESOLVERS;

/** What the DNS tool lists for a domain. */
export const RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'HTTPS', 'SVCB', 'SRV', 'NAPTR', 'SSHFP', 'DS', 'DNSKEY'] as const;
const TYPE_NUMBERS: Record<number, string> = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 12: 'PTR', 15: 'MX', 16: 'TXT', 28: 'AAAA', 33: 'SRV', 35: 'NAPTR', 43: 'DS', 44: 'SSHFP', 48: 'DNSKEY', 52: 'TLSA', 64: 'SVCB', 65: 'HTTPS', 257: 'CAA' };

type Answer = { name: string; type: string; ttl: number; data: string };
type DohResult = { status: number; ad: boolean; answers: Answer[]; /** Types in the NSEC record of exactly this name (signed zones). */ nsec: string[] | null };

const RCODES: Record<number, string> = { 0: 'NOERROR', 1: 'FORMERR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 4: 'NOTIMP', 5: 'REFUSED' };
export function rcodeName(status: number): string {
  return RCODES[status] ?? `RCODE${status}`;
}

const withoutDot = (name: string) => name.replace(/\.$/, '');

/** `unchecked` asks for the answer even when its DNSSEC signature is wrong. */
export async function doh(name: string, type: string, resolver: ResolverName = 'cloudflare', unchecked = false): Promise<DohResult> {
  const url = `${RESOLVERS[resolver]}?name=${encodeURIComponent(name)}&type=${type}&do=1${unchecked ? '&cd=1' : ''}`;
  const response = await fetch(url, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(5_000), cache: 'no-store' });
  if (!response.ok) throw new Error(`doh_${response.status}`);
  const body = (await response.json()) as { Status: number; AD?: boolean } & Partial<Record<'Answer' | 'Authority', { name: string; type: number; TTL: number; data: string }[]>>;
  const nsec = body.Authority?.find((a) => a.type === 47 && withoutDot(a.name).toLowerCase() === name.toLowerCase());
  return {
    status: body.Status,
    ad: Boolean(body.AD),
    nsec: nsec ? nsec.data.split(/\s+/).slice(1) : null,
    answers: (body.Answer ?? []).map((a) => ({ name: withoutDot(a.name), type: TYPE_NUMBERS[a.type] ?? String(a.type), ttl: a.TTL, data: a.data })),
  };
}

/** Records of `type` only (a CNAME chain also shows up in the answer section). */
export function only(result: DohResult, type: string): Answer[] {
  return result.answers.filter((a) => a.type === type);
}

/** Like doh(), but a resolver that could not answer (SERVFAIL …) is an error: it must not look like "no such record". */
export async function answer(name: string, type: string, resolver?: ResolverName): Promise<DohResult> {
  const result = await doh(name, type, resolver);
  if (result.status !== 0 && result.status !== 3) throw new Error('dns_failed');
  return result;
}

export type NameState = 'ok' | 'missing' | 'dnssec_broken' | 'dns_failed';

/** Does the name exist, and can it be looked up at all? */
export async function nameState(name: string): Promise<NameState> {
  const { status } = await doh(name, 'A');
  if (status === 0) return 'ok';
  if (status === 3) return 'missing';
  // Resolvers refuse answers whose signature is wrong; asked not to check, they give them.
  return (await doh(name, 'A', 'cloudflare', true)).status === 0 ? 'dnssec_broken' : 'dns_failed';
}

/** Is there anything at or below `name`? Null when the domain's servers do not let that be seen (see dnsProof.ts). */
export async function nameExists(name: string): Promise<boolean | null> {
  const beside = `_${crypto.randomUUID().slice(0, 8)}${name.slice(name.indexOf('.'))}`;
  const [reply, random] = await Promise.all([doh(name, 'TXT'), doh(beside, 'TXT').catch(() => null)]);
  return exists(reply, random);
}

/** For tools that have nothing to say about a name that does not work. */
export async function mustWork(name: string): Promise<void> {
  const state = await nameState(name);
  if (state !== 'ok') throw new Error(state === 'missing' ? 'unknown_name' : state);
}

/** The A or AAAA addresses of a name. */
export async function addressesOf(name: string, type: 'A' | 'AAAA', resolver?: ResolverName): Promise<string[]> {
  return only(await answer(name, type, resolver), type).map((a) => a.data);
}

/** Every address of a name, IPv4 first. */
export async function allAddresses(name: string): Promise<string[]> {
  return (await Promise.all([addressesOf(name, 'A'), addressesOf(name, 'AAAA')])).flat();
}

/** Host names from NS or CNAME records. */
export async function hostsOf(name: string, type: 'NS' | 'CNAME'): Promise<string[]> {
  return only(await answer(name, type), type).map((a) => withoutDot(a.data).toLowerCase());
}

/** MX records, the preferred server first. A null MX (RFC 7505: "0 .") has an empty host. */
export async function mxOf(name: string): Promise<{ priority: number; host: string }[]> {
  return only(await answer(name, 'MX'), 'MX')
    .map((a) => {
      const [priority, host = ''] = a.data.split(/\s+/);
      return { priority: Number(priority), host: withoutDot(host).toLowerCase() };
    })
    .sort((a, b) => a.priority - b.priority);
}

/** TXT data arrives quoted and possibly split into strings; join it back. */
export function txtValue(data: string): string {
  const parts = data.match(/"((?:[^"\\]|\\.)*)"/g);
  return parts ? parts.map((p) => p.slice(1, -1).replace(/\\(.)/g, '$1')).join('') : data;
}

/** A and AAAA as the domain's own name servers answer them (over TCP). */
export async function authoritative(domain: string, nameServers: string[]): Promise<{ server: string; a: string[]; aaaa: string[]; error?: string }[]> {
  return Promise.all(
    nameServers.slice(0, 4).map(async (server) => {
      try {
        const [ip] = await resolvePublic(server);
        const [a, aaaa] = await withTimeout(
          Promise.all([queryTcp(ip.address, domain, 'A'), queryTcp(ip.address, domain, 'AAAA')]),
          6_000,
        );
        return { server, a: a.sort(), aaaa: aaaa.sort() };
      } catch (error) {
        return { server, a: [], aaaa: [], error: (error as Error).message };
      }
    }),
  );
}

/** The zone that holds `name`: walk up until a SOA answers for that exact name. */
export async function zoneOf(name: string): Promise<string> {
  const labels = name.split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join('.');
    const soa = await doh(candidate, 'SOA');
    if (only(soa, 'SOA').some((a) => a.name === candidate)) return candidate;
  }
  return labels.slice(-2).join('.');
}

export async function txt(name: string): Promise<string[]> {
  const result = await doh(name, 'TXT');
  return only(result, 'TXT').map((a) => txtValue(a.data));
}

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
export type DohResult = { status: number; ad: boolean; answers: Answer[]; /** Types in the NSEC record of exactly this name (signed zones). */ nsec: string[] | null };

const RCODES: Record<number, string> = { 0: 'NOERROR', 1: 'FORMERR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 4: 'NOTIMP', 5: 'REFUSED' };
export function rcodeName(status: number): string {
  return RCODES[status] ?? `RCODE${status}`;
}

export const withoutDot = (name: string) => name.replace(/\.$/, '');

/** `unchecked` asks for the answer even when its DNSSEC signature is wrong. */
export async function doh(name: string, type: string, resolver: ResolverName = 'cloudflare', unchecked = false): Promise<DohResult> {
  const url = `${RESOLVERS[resolver]}?name=${encodeURIComponent(name)}&type=${type}&do=1${unchecked ? '&cd=1' : ''}`;
  const response = await fetch(url, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(5_000), cache: 'no-store' });
  if (!response.ok) throw new Error(`doh_${response.status}`);
  const body = (await response.json()) as { Status: number; AD?: boolean } & Partial<Record<'Answer' | 'Authority', { name: string; type: number; TTL: number; data: string }[]>>;
  if (!Number.isInteger(body.Status)) throw new Error('dns_failed');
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
  return requireAnswer(result);
}

export function requireAnswer(result: DohResult): DohResult {
  if (result.status !== 0 && result.status !== 3) throw new Error('dns_failed');
  return result;
}

/** TXT data arrives quoted and possibly split into strings; join it back. */
export function txtValue(data: string): string {
  const parts = data.match(/"((?:[^"\\]|\\.)*)"/g);
  return parts ? parts.map((p) => p.slice(1, -1).replace(/\\(.)/g, '$1')).join('') : data;
}

/** Keep each record type's failure distinct from a successful empty answer. */
export async function recordSet(domain: string, query = doh) {
  const rows = await Promise.all(RECORD_TYPES.map(async (type) => {
    const reply = await query(domain, type).catch(() => null);
    const status = reply ? rcodeName(reply.status) : 'UNAVAILABLE';
    if (!reply || (reply.status !== 0 && reply.status !== 3)) return { type, status, records: null, validated: null };
    const records = only(reply, type).map((a) => type === 'TXT' ? { ...a, data: txtValue(a.data) } : a);
    return { type, status, records, validated: reply.ad };
  }));
  if (rows.every((row) => row.status === 'UNAVAILABLE')) throw new Error('dns_failed');
  return {
    records: Object.fromEntries(rows.map((row) => [row.type, row.records])),
    statuses: Object.fromEntries(rows.map((row) => [row.type, row.status])),
    validated: rows.find((row) => row.type === 'A')!.validated,
  };
}

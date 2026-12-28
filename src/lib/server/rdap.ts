import { connect } from 'node:net';
import { cidrContains, parseCidr, type Address } from '@/lib/ip';
import { parseWhois, whoisVerdict, type WhoisFields } from '@/lib/whoisText';
import { cached } from './guard';
import { safeLookup } from './safeNet';

// Registration data: RDAP (JSON, the modern WHOIS) through IANA's bootstrap
// files, which say which registry serves each TLD / address block / AS range.
// TLDs without RDAP (.jp among them) fall back to classic WHOIS on port 43,
// with the server named in IANA's TLD record.

type Bootstrap = { services: [string[], string[]][] };

async function bootstrap(kind: 'dns' | 'ipv4' | 'ipv6' | 'asn'): Promise<Bootstrap> {
  return cached(`rdap-bootstrap:${kind}`, 24 * 3600_000, async () => {
    const response = await fetch(`https://data.iana.org/rdap/${kind}.json`, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error('bootstrap_failed');
    return response.json() as Promise<Bootstrap>;
  });
}

/** RDAP servers that answer although IANA's list lacks them. The WHOIS of .ch and .li turns this server away. */
const UNLISTED: Record<string, string[]> = { ch: ['https://rdap.nic.ch/'], li: ['https://rdap.nic.li/'] };

function base(urls: string[]): string {
  const url = urls.find((u) => u.startsWith('https://')) ?? urls[0];
  return url.endsWith('/') ? url : `${url}/`;
}

async function rdapGet(url: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(url, { headers: { Accept: 'application/rdap+json' }, signal: AbortSignal.timeout(10_000), redirect: 'follow' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`rdap_${response.status}`);
  return response.json();
}

type VCard = [string, Record<string, unknown>, string, unknown][];
type Entity = { roles?: string[]; vcardArray?: ['vcard', VCard]; handle?: string; entities?: Entity[] };
type Event = { eventAction: string; eventDate: string };

function vcardValue(entity: Entity, field: string): string | null {
  const item = entity.vcardArray?.[1]?.find((entry) => entry[0] === field);
  const value = item?.[3];
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string' && v).join(', ') || null;
  return null;
}

function flattenEntities(entities: Entity[] = []): Entity[] {
  return entities.flatMap((e) => [e, ...flattenEntities(e.entities)]);
}

/** The published address for reporting abuse; other contacts' details are left out. */
function abuseContact(entities: Entity[] | undefined) {
  const abuse = flattenEntities(entities).find((e) => e.roles?.includes('abuse'));
  const email = abuse ? vcardValue(abuse, 'email') : null;
  const phone = abuse ? (vcardValue(abuse, 'tel')?.replace(/^tel:/, '') ?? null) : null;
  return email || phone ? { email, phone } : null;
}

function people(entities: Entity[] | undefined) {
  return flattenEntities(entities)
    .map((e) => ({ roles: e.roles ?? [], name: vcardValue(e, 'fn'), org: vcardValue(e, 'org'), handle: e.handle ?? null }))
    .filter((p) => p.name || p.org);
}

function events(list: Event[] | undefined) {
  return Object.fromEntries((list ?? []).map((e) => [e.eventAction, e.eventDate]));
}

type Registration =
  | { source: 'rdap'; url: string; kind: 'domain'; name: string; status: string[]; events: Record<string, string>; registrar: string | null; nameServers: string[]; dnssec: boolean | null; contacts: ReturnType<typeof people>; abuse: ReturnType<typeof abuseContact> }
  | { source: 'rdap'; url: string; kind: 'ip'; name: string | null; handle: string | null; range: string; cidrs: string[]; country: string | null; type: string | null; events: Record<string, string>; contacts: ReturnType<typeof people>; abuse: ReturnType<typeof abuseContact> }
  | { source: 'rdap'; url: string; kind: 'asn'; name: string | null; handle: string | null; range: string; country: string | null; events: Record<string, string>; contacts: ReturnType<typeof people>; abuse: ReturnType<typeof abuseContact> }
  | { source: 'whois'; server: string; kind: 'domain'; name: string; raw: string; fields: WhoisFields };

export async function domainRegistration(domain: string): Promise<Registration | null> {
  const labels = domain.split('.');
  const tld = labels[labels.length - 1];
  const servers = (await bootstrap('dns')).services.find(([tlds]) => tlds.includes(tld))?.[1] ?? UNLISTED[tld];
  if (!servers) return whoisDomain(domain);

  // Try the name as typed, then its parents (www.example.com -> example.com).
  for (let i = 0; i < Math.min(labels.length - 1, 3); i++) {
    const name = labels.slice(i).join('.');
    const url = `${base(servers)}domain/${name}`;
    // A registry whose RDAP is down may still answer classic WHOIS.
    const data = await rdapGet(url).catch((error: unknown) => (i === 0 ? undefined : Promise.reject(error)));
    if (data === undefined) return whoisDomain(domain);
    if (!data) continue;
    const nameservers = (data.nameservers as { ldhName?: string }[] | undefined) ?? [];
    const registrar = flattenEntities(data.entities as Entity[]).find((e) => e.roles?.includes('registrar'));
    return {
      source: 'rdap',
      url,
      kind: 'domain',
      name: String(data.ldhName ?? name).toLowerCase(),
      status: (data.status as string[]) ?? [],
      events: events(data.events as Event[]),
      registrar: registrar ? (vcardValue(registrar, 'fn') ?? vcardValue(registrar, 'org')) : null,
      nameServers: nameservers.map((n) => (n.ldhName ?? '').toLowerCase().replace(/\.$/, '')).filter(Boolean),
      dnssec: (data.secureDNS as { delegationSigned?: boolean } | undefined)?.delegationSigned ?? null,
      contacts: people(data.entities as Entity[]).filter((p) => !p.roles.includes('registrar')),
      abuse: abuseContact(data.entities as Entity[]),
    };
  }
  return null;
}

export async function ipRegistration(address: Address, ip: string): Promise<Registration | null> {
  const services = (await bootstrap(address.family === 4 ? 'ipv4' : 'ipv6')).services;
  const service = services.find(([cidrs]) => cidrs.some((c) => {
    const parsed = parseCidr(c);
    return parsed ? cidrContains(parsed, address) : false;
  }));
  if (!service) return null;
  const url = `${base(service[1])}ip/${ip}`;
  const data = await rdapGet(url);
  if (!data) return null;
  const cidrs = ((data.cidr0_cidrs as { v4prefix?: string; v6prefix?: string; length: number }[]) ?? []).map((c) => `${c.v4prefix ?? c.v6prefix}/${c.length}`);
  return {
    source: 'rdap',
    url,
    kind: 'ip',
    name: (data.name as string) ?? null,
    handle: (data.handle as string) ?? null,
    range: `${data.startAddress} - ${data.endAddress}`,
    cidrs,
    country: (data.country as string) ?? null,
    type: (data.type as string) ?? null,
    events: events(data.events as Event[]),
    contacts: people(data.entities as Entity[]),
    abuse: abuseContact(data.entities as Entity[]),
  };
}

export async function asnRegistration(asn: number): Promise<Registration | null> {
  const service = (await bootstrap('asn')).services.find(([ranges]) => ranges.some((r) => {
    const [lo, hi] = r.split('-').map(Number);
    return asn >= lo && asn <= (hi ?? lo);
  }));
  if (!service) return null;
  const url = `${base(service[1])}autnum/${asn}`;
  const data = await rdapGet(url);
  if (!data) return null;
  return {
    source: 'rdap',
    url,
    kind: 'asn',
    name: (data.name as string) ?? null,
    handle: (data.handle as string) ?? null,
    range: data.startAutnum === data.endAutnum ? `AS${data.startAutnum}` : `AS${data.startAutnum} - AS${data.endAutnum}`,
    country: (data.country as string) ?? null,
    events: events(data.events as Event[]),
    contacts: people(data.entities as Entity[]),
    abuse: abuseContact(data.entities as Entity[]),
  };
}

const WHOIS_MAX_BYTES = 64 * 1024;

function whoisQuery(server: string, query: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const socket = connect({ host: server, port: 43, lookup: safeLookup, timeout: 8_000 }, () => socket.write(`${query}\r\n`));
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > WHOIS_MAX_BYTES) socket.destroy();
      else chunks.push(chunk);
    });
    socket.on('timeout', () => socket.destroy(new Error('timeout')));
    socket.on('error', reject);
    socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

async function whoisDomain(domain: string): Promise<Registration | null> {
  const tld = domain.split('.').pop()!;
  const iana = await cached(`whois-iana:${tld}`, 24 * 3600_000, () => whoisQuery('whois.iana.org', tld));
  // IANA names a TLD's WHOIS server on a "whois:" line ("refer:" for some other queries); the line is empty when there is none (.gr, .vn).
  const server = /^(?:whois|refer):[ \t]*(\S+)/im.exec(iana)?.[1];
  if (!server) throw new Error('registry_none');
  let unclear = false;
  // Try the name as typed, then its parents (www.example.co.jp -> example.co.jp).
  for (let name = domain; name.includes('.'); name = name.slice(name.indexOf('.') + 1)) {
    // JPRS answers in Japanese unless asked for English with "/e"; DENIC shows name servers only with "-T dn".
    const raw = await whoisQuery(server, server === 'whois.jprs.jp' ? `${name}/e` : server === 'whois.denic.de' ? `-T dn ${name}` : name).catch((error: unknown) => {
      throw new Error('registry_silent', { cause: error });
    });
    const fields = parseWhois(raw);
    const verdict = whoisVerdict(raw, fields);
    unclear ||= verdict === 'unclear';
    if (verdict === 'registered') return { source: 'whois', server, kind: 'domain', name, raw: raw.trim(), fields };
  }
  // Turned away, or answered with something this site cannot read: that does not mean "not registered".
  if (unclear) throw new Error('registry_silent');
  return null;
}

export type WhoisData = { query: string; result: Registration };

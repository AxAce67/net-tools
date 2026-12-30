import { AGENTS } from './agents.ts';

// Lookups whose answer is known, one or more per outside source this site
// depends on. src/lib/server/selfCheck.ts runs them once a day, so that a
// registry changing its layout or a service going away is noticed before a
// visitor gets a wrong answer. Choose facts that do not change for years.

/** A tool's answer as parsed JSON; the cases reach into it freely, and a missing part counts as a failure. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Answer = any;

export type Case = { name: string; /** Path below /api/ */ path: string; status?: number; /** Null when right, else what is wrong. */ check: (data: Answer) => string | null };

const expect = (right: unknown, wrong: string) => (right ? null : wrong);
const REGIONS = AGENTS.map((a) => a.region);

/** A name that nobody would register: "free" must be told from "registered", per kind of registry. */
const FREE = 'aki-selfcheck-7f3k2q';

const whois = (domain: string, check: Case['check']): Case => ({ name: `WHOIS ${domain}`, path: `whois?q=${domain}`, check });
const fields = (domain: string, ...names: string[]) => whois(domain, (d) => names.map((name) => expect(d.result.fields[name]?.length, `no ${name}`)).find(Boolean) ?? null);

export const CASES: Case[] = [
  whois('google.com', (d) => expect(d.result.events.registration.startsWith('1997-09-15') && /markmonitor/i.test(d.result.registrar), 'registration date or registrar')),
  whois('web.app', (d) => expect(d.result.source === 'rdap' && d.result.events.expiration, 'no expiry from RDAP')),
  fields('yahoo.co.jp', 'registrant', 'registered', 'expires', 'nameServers'),
  fields('google.eu', 'registrar', 'nameServers'),
  fields('discord.gg', 'registrar', 'registered', 'nameServers'),
  { name: 'WHOIS free .com', path: `whois?q=${FREE}.com`, status: 404, check: (d) => expect(d.error === 'not_found', `said ${d.error}`) },
  { name: 'WHOIS free .jp', path: `whois?q=${FREE}.jp`, status: 404, check: (d) => expect(d.error === 'not_found', `said ${d.error}`) },
  {
    name: 'DNS',
    path: 'dns?q=one.one.one.one',
    check: (d) => expect(d.records.A.some((r: Answer) => r.data === '1.1.1.1') && d.dnssec.validated, 'A record or DNSSEC') ?? expect(d.compare.length >= 3 && d.compare.every((r: Answer) => r.a?.includes('1.1.1.1')), 'a resolver differs or is silent'),
  },
  { name: 'NTP', path: 'insights?kind=clock', check: (d) => expect(['ntp-sg.aki.sh', 'ntp-us.aki.sh'].includes(d.server) && !d.conflict && Number.isInteger(d.sample?.stratum) && d.sample.stratum >= 1 && d.sample.stratum <= 15 && Number.isFinite(d.sample.delay), 'no valid NTP sample') },
  { name: 'Regional endpoints', path: 'regions', check: (d) => regions(d, (r) => r.publicPing?.ok && r.control?.ok && r.measurement?.ok) },
  { name: 'DNS from the regions', path: 'propagation?q=one.one.one.one&type=A', check: (d) => regions(d, (r) => r.values?.includes('1.1.1.1')) },
  { name: 'Ping from the regions', path: 'measure?kind=ping&q=1.1.1.1', check: (d) => regions(d, (r) => r.received > 0) },
  { name: 'SSL', path: 'ssl?q=aki.sh', check: (d) => expect(d.authorized && d.chain.length > 1, 'a good certificate is not accepted') },
  { name: 'SSL expired', path: 'ssl?q=expired.badssl.com', check: (d) => expect(d.authorized === false && d.authorizationError === 'CERT_HAS_EXPIRED', 'an expired certificate is not recognised') },
  { name: 'HTTP', path: 'http?q=http://github.com', check: (d) => expect(d.httpsRedirect && d.final.status === 200, 'redirect or final status') },
  { name: 'Mail', path: 'mail?q=gmail.com', check: (d) => expect(d.mx.records.length && d.spf.record && d.dmarc.policy && d.mtaSts.enforced, 'MX, SPF, DMARC or MTA-STS') },
  { name: 'Mail server connection', path: 'smtp?q=gmail.com', check: (d) => expect(d.servers.some((s: Answer) => s.state === 'encrypted'), 'no encrypted answer') },
  { name: 'BGP', path: 'bgp?q=AS13335', check: (d) => expect(/cloudflare/i.test(d.holder) && d.v4.length > 100 && d.v6.length > 100 && d.via.length, 'holder, prefixes or neighbours') },
  // Lists come and go one at a time; the page says which did not answer.
  { name: 'Blocklists', path: 'blacklist?q=1.1.1.1', check: (d) => { const answered = d.ip.results.filter((r: Answer) => r.status === 'clean' || r.status === 'listed').length; return expect(answered >= 5, `only ${answered} lists answer`); } },
  { name: 'Subdomains', path: 'subdomains?q=aki.sh', check: (d) => expect(d.names.includes('net.aki.sh') || d.names.includes('*.aki.sh'), 'known names are missing') },
  { name: 'Site stack', path: 'stack?q=wordpress.org', check: (d) => expect(d.findings.some((f: Answer) => f.name === 'WordPress'), 'WordPress is not recognised') },
  { name: 'IPv6 support', path: 'ipv6?q=google.com', check: (d) => expect(d.web.length && d.mx.length && d.ns.length, 'addresses are missing') },
  { name: 'IP information', path: 'ipinfo?q=193.0.6.139', check: (d) => { const [ip] = d.addresses; return expect(ip.country.code === 'NL' && ip.asn.number === 3333 && ip.hostname && ip.abuse.length, 'country, network, reverse name or abuse contact'); } },
];

function regions(data: Answer, works: (result: Answer) => unknown) {
  const down = REGIONS.flatMap((region) => {
    const row = data.results.find((r: Answer) => r?.region === region);
    if (row && !row.error && works(row)) return [];
    const reason = row?.error ?? row?.control?.error ?? row?.measurement?.error ?? row?.publicPing?.error;
    return [reason ? `${region} (${reason})` : region];
  });
  return down.length ? `${down.join(', ')} did not answer` : null;
}

/** What is wrong with this answer, or null. Never throws: an answer of another shape is itself a finding. */
export function judge({ path, status = 200, check }: Case, answered: number, data: unknown): string | null {
  try {
    if (path === 'regions' && answered === 503 && Array.isArray((data as Answer)?.results)) return check(data) ?? 'HTTP 503';
    if (answered !== status) return `HTTP ${answered}${(data as Answer)?.error ? ` (${(data as Answer).error})` : ''}`;
    return check(data);
  } catch (error) {
    return `answer has another shape: ${(error as Error).message}`;
  }
}

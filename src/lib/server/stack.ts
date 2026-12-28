import { parseAddress } from '@/lib/ip';
import { checkUrl } from './httpCheck';
import { addressesOf, allAddresses, hostsOf, mustWork, mxOf, txt, zoneOf } from './dns';
import { describeLookedUp } from './lookup';
import { fetchPage } from './page';
import { inspectTls } from './tls';
import { CLOUDS, CNAME_HOSTS, DNS_PROVIDERS, isOwn, MAIL_PROVIDERS, provider, RENTED, RULES, serviceOfTxt, type Category } from './stackRules';

// "What is behind this site": who serves it (CDN, hosting, network), the
// software it seems to run, where its DNS and mail are, and its certificate.
// Everything comes from public signals (DNS, headers, the first 256 KB of the
// page), so it is a best guess, and each finding says what it was based on.
// The signals themselves are in stackRules.ts.

type Finding = { name: string; category: Category; evidence: string };

/** A server of the domain whose company is not in our lists: whose name it carries, and whose network it is in. */
type Server = { host: string; own: boolean; org: string | null; asn: number | null };

/** Networks of companies that answer DNS under their customers' own names (ns1.pixiv.net is Cloudflare's). */
const DNS_COMPANY = /cloudflare|akamai|nsone|ns1|ultradns|vercara|fastly/i;

async function look(host: string, zone: string, notOwn?: RegExp): Promise<{ server: Server; hostname: string | null }> {
  const [ip] = await allAddresses(host).catch(() => []);
  const address = ip ? parseAddress(ip) : null;
  const info = address ? await describeLookedUp(address).catch(() => null) : null;
  const org = info?.asn?.org ?? null;
  return { server: { host, own: isOwn(host, zone) && !(org && notOwn?.test(org)), org, asn: info?.asn?.number ?? null }, hostname: info?.hostname ?? null };
}

export async function inspectStack(domain: string) {
  await mustWork(domain);
  const zone = await zoneOf(domain).catch(() => domain);
  const [cnames, a, aaaa, ns, mx, texts] = await Promise.all([
    hostsOf(domain, 'CNAME').catch(() => []),
    addressesOf(domain, 'A').catch(() => []),
    addressesOf(domain, 'AAAA').catch(() => []),
    hostsOf(zone, 'NS').catch(() => []),
    mxOf(domain).then((records) => records.map((r) => r.host).filter(Boolean)).catch(() => null),
    txt(zone).catch(() => []),
  ]);

  // The networks the site's addresses belong to.
  const networks = await Promise.all(
    [...a.slice(0, 2), ...aaaa.slice(0, 1)].map(async (ip) => {
      const address = parseAddress(ip);
      if (!address) return null;
      const info = await describeLookedUp(address);
      return { ip, org: info.asn?.org ?? null, asn: info.asn?.number ?? null, country: info.country?.code ?? null, hostname: info.hostname };
    }),
  );

  let page: Awaited<ReturnType<typeof fetchPage>> | null = null;
  let finalUrl: string | null = null;
  let http: Awaited<ReturnType<typeof checkUrl>> | null = null;
  if (a.length || aaaa.length) {
    try {
      http = await checkUrl(new URL(`https://${domain}/`));
      finalUrl = http.final.url;
      page = await fetchPage(new URL(finalUrl));
    } catch {
      // the site does not answer over HTTPS; the DNS findings still stand
    }
  }
  const tls = a.length || aaaa.length ? await inspectTls(domain).catch(() => null) : null;

  const findings: Finding[] = [];
  const seen = new Set<string>();
  const add = (f: Finding) => {
    // One company can do several things: DNS and mail, say.
    if (!seen.has(`${f.category}:${f.name}`)) {
      seen.add(`${f.category}:${f.name}`);
      findings.push(f);
    }
  };
  if (page) {
    const generator = /<meta[^>]+name=["']generator["'][^>]+content=["']([^"']{1,80})["']/i.exec(page.html)?.[1] ?? /<meta[^>]+content=["']([^"']{1,80})["'][^>]+name=["']generator["']/i.exec(page.html)?.[1];
    for (const rule of RULES) {
      const fromHeader = rule.header?.(page.headers);
      if (fromHeader) {
        add({ name: rule.name, category: rule.category, evidence: fromHeader.slice(0, 120) });
        continue;
      }
      const cookie = rule.cookie ? page.cookieNames.find((c) => rule.cookie!.test(c)) : undefined;
      if (cookie) {
        add({ name: rule.name, category: rule.category, evidence: `cookie: ${cookie}` });
        continue;
      }
      const match = rule.html ? rule.html.exec(page.html) : null;
      if (match) add({ name: rule.name, category: rule.category, evidence: `HTML: ${match[0].slice(0, 80)}` });
    }
    if (generator && !findings.some((f) => generator.toLowerCase().startsWith(f.name.toLowerCase()))) add({ name: generator, category: 'cms', evidence: 'meta generator' });
  }
  for (const cname of cnames) {
    for (const { pattern, name, category } of CNAME_HOSTS) if (pattern.test(cname)) add({ name, category, evidence: `CNAME ${cname}` });
  }
  // What a server calls itself still says something when no rule knows it.
  const software = page?.headers.get('server') ?? '';
  if (software && software.length <= 40 && !findings.some((f) => f.category === 'server' || f.evidence.startsWith('server: ') || software.toLowerCase().startsWith(f.name.toLowerCase()))) {
    add({ name: software, category: 'server', evidence: `server: ${software}` });
  }
  for (const network of networks) {
    const host = network?.hostname && provider([network.hostname], [...RENTED, ...CLOUDS]);
    if (host) add({ name: host.name, category: 'hosting', evidence: `PTR ${host.host}` });
  }
  const dnsProvider = provider(ns, DNS_PROVIDERS);
  if (dnsProvider) add({ name: dnsProvider.name, category: 'dns', evidence: `NS ${dnsProvider.host}` });
  const mailProvider = provider(mx ?? [], MAIL_PROVIDERS);
  if (mailProvider) add({ name: mailProvider.name, category: 'mail', evidence: `MX ${mailProvider.host}` });
  const [dnsServer, mail] = await Promise.all([!dnsProvider && ns[0] ? look(ns[0], zone, DNS_COMPANY) : null, !mailProvider && mx?.[0] ? look(mx[0], zone) : null]);
  // Rented web servers take mail under the customer's own name; the reverse name gives the company away.
  const rented = mail?.hostname ? provider([mail.hostname], RENTED) : null;
  if (rented) add({ name: rented.name, category: 'mail', evidence: `MX ${mail!.server.host}, PTR ${rented.host}` });

  const services = new Map<string, string>();
  for (const text of texts) {
    const service = serviceOfTxt(text);
    if (service && !services.has(service)) services.set(service, text.slice(0, 80));
  }

  return {
    domain,
    finalUrl,
    status: page?.status ?? null,
    cnames,
    networks: networks.filter((n) => n !== null),
    nameServers: ns,
    /** Null when the question about them got no answer. */
    mailServers: mx,
    dnsServer: dnsServer?.server ?? null,
    mailServer: rented ? null : (mail?.server ?? null),
    findings,
    /** Outside services the domain was registered with at some time, and the TXT record that shows it. */
    services: [...services].map(([name, evidence]) => ({ name, evidence })),
    protocols: {
      http3: http?.http3 ?? false,
      http2: tls?.alpn === 'h2',
      tls: tls?.protocol ?? null,
      hsts: http?.security.find((h) => h.name === 'strict-transport-security')?.present ?? false,
    },
    certificate: tls?.chain[0] ? { issuer: tls.chain[0].issuer, authority: tls.chain[0].authority, daysLeft: tls.chain[0].daysLeft, keyType: tls.chain[0].keyType } : null,
    server: page?.headers.get('server') ?? null,
  };
}

export type StackData = Awaited<ReturnType<typeof inspectStack>>;

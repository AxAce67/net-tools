import { parseAddress } from '@/lib/ip';
import { checkUrl } from './httpCheck';
import { addressesOf, hostsOf, mustWork, mxOf, zoneOf } from './dns';
import { describeLookedUp } from './lookup';
import { fetchPage } from './page';
import { inspectTls } from './tls';
import { CNAME_HOSTS, DNS_PROVIDERS, MAIL_PROVIDERS, RULES, type Category } from './stackRules';

// "What is behind this site": who serves it (CDN, hosting, network), the
// software it seems to run, where its DNS and mail are, and its certificate.
// Everything comes from public signals (DNS, headers, the first 256 KB of the
// page), so it is a best guess, and each finding says what it was based on.
// The signals themselves are in stackRules.ts.

type Finding = { name: string; category: Category; evidence: string };

/** The first host that a known company runs, and that company. */
function provider(hosts: string[], table: [RegExp, string][]): { name: string; host: string } | null {
  for (const host of hosts) for (const [pattern, name] of table) if (pattern.test(host)) return { name, host };
  return null;
}

export async function inspectStack(domain: string) {
  await mustWork(domain);
  const zone = await zoneOf(domain).catch(() => domain);
  const [cnames, a, aaaa, ns, mx] = await Promise.all([
    hostsOf(domain, 'CNAME').catch(() => []),
    addressesOf(domain, 'A').catch(() => []),
    addressesOf(domain, 'AAAA').catch(() => []),
    hostsOf(zone, 'NS').catch(() => []),
    mxOf(domain).then((records) => records.map((r) => r.host).filter(Boolean)).catch(() => []),
  ]);

  // The networks the site's addresses belong to.
  const networks = await Promise.all(
    [...a.slice(0, 2), ...aaaa.slice(0, 1)].map(async (ip) => {
      const address = parseAddress(ip);
      if (!address) return null;
      const info = await describeLookedUp(address);
      return { ip, org: info.asn?.org ?? null, asn: info.asn?.number ?? null, country: info.country?.code ?? null };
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
    if (!seen.has(f.name)) {
      seen.add(f.name);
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
  const dnsProvider = provider(ns, DNS_PROVIDERS);
  if (dnsProvider) add({ name: dnsProvider.name, category: 'dns', evidence: `NS ${dnsProvider.host}` });
  const mailProvider = provider(mx, MAIL_PROVIDERS);
  if (mailProvider) add({ name: mailProvider.name, category: 'mail', evidence: `MX ${mailProvider.host}` });

  return {
    domain,
    finalUrl,
    status: page?.status ?? null,
    cnames,
    networks: networks.filter((n) => n !== null),
    nameServers: ns,
    mailServers: mx,
    findings,
    protocols: {
      http3: http?.http3 ?? false,
      http2: tls?.alpn === 'h2',
      tls: tls?.protocol ?? null,
      hsts: http?.security.find((h) => h.name === 'strict-transport-security')?.present ?? false,
    },
    certificate: tls?.chain[0] ? { issuer: tls.chain[0].issuer, daysLeft: tls.chain[0].daysLeft, keyType: tls.chain[0].keyType } : null,
    server: page?.headers.get('server') ?? null,
  };
}

export type StackData = Awaited<ReturnType<typeof inspectStack>>;

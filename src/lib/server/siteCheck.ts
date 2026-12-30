import { dmarcStrength, spfStrength } from '@/lib/mailPolicy';
import { checkUrl } from './httpCheck';
import { checkMail } from './mail';
import { addressesOf, answer, hostsOf, nameState, only, zoneOf } from './dns';
import { domainTls } from './tls';
import { fetchText } from './page';

// The overall check of a domain (like internet.nl): the web site, DNS and
// mail, each item judged pass / warn / fail. The page turns the item ids into
// sentences; `value` carries the detail to show next to them.

export type Verdict = 'pass' | 'warn' | 'fail' | 'info' | 'error';
type Item = { id: string; verdict: Verdict; value?: string | number | null };
type Section = { id: 'web' | 'dns' | 'mail'; items: Item[] };

async function attempt<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch {
    return null;
  }
}

/** Does any of these hosts have an IPv6 address? An error when none was seen but one could not be asked about. */
async function anyIpv6(hosts: string[]): Promise<Verdict> {
  const found = await Promise.all(hosts.map((host) => attempt(() => addressesOf(host, 'AAAA'))));
  return found.some((addresses) => addresses?.length) ? 'pass' : found.includes(null) ? 'error' : 'warn';
}

export async function checkDomain(domain: string) {
  const state = await nameState(domain);
  if (state === 'missing' || state === 'dns_failed') throw new Error(state === 'missing' ? 'unknown_name' : state);
  const zone = await zoneOf(domain).catch(() => null);
  const [a, v6, ns, ds, caa, tls, http, mail, securityTxt] = await Promise.all([
    attempt(() => addressesOf(domain, 'A')),
    attempt(() => addressesOf(domain, 'AAAA')),
    zone === null ? null : attempt(() => hostsOf(zone, 'NS')),
    zone === null ? null : attempt(async () => only(await answer(zone, 'DS'), 'DS').length > 0),
    zone === null ? null : attempt(async () => {
      // CAA applies from the closest name that has it, up to the zone.
      for (let name = domain; ; name = name.slice(name.indexOf('.') + 1)) {
        const records = only(await answer(name, 'CAA'), 'CAA');
        if (records.length || name === zone || !name.includes('.')) return records.map((r) => r.data);
      }
    }),
    attempt(() => domainTls(domain)),
    // Without an answer on port 80, HTTPS still tells about the headers.
    attempt(async () => (await attempt(() => checkUrl(new URL(`http://${domain}/`)))) ?? checkUrl(new URL(`https://${domain}/`))),
    attempt(() => checkMail(domain, null)),
    attempt(async () => (await fetchText(new URL(`https://${domain}/.well-known/security.txt`))) ?? (await fetchText(new URL(`https://${domain}/security.txt`)))),
  ]);

  const hasWeb = (a?.length ?? 0) + (v6?.length ?? 0) > 0;
  const web: Item[] = [];
  if (!hasWeb) {
    web.push({ id: 'noWeb', verdict: a === null || v6 === null ? 'error' : 'info' });
  } else {
    const leaf = tls?.chain[0];
    web.push(
      // A page that came over HTTPS shows that it works, whatever went wrong with the closer look.
      !tls ? { id: 'https', verdict: http?.final.url.startsWith('https:') ? 'error' : 'fail' } : { id: 'https', verdict: tls.authorized && !tls.revoked ? 'pass' : 'fail', value: tls.revoked ? 'CERT_REVOKED' : tls.authorized ? leaf?.issuer : tls.authorizationError },
      leaf ? { id: 'certDays', verdict: leaf.daysLeft < 0 ? 'fail' : leaf.endsSoon ? 'warn' : 'pass', value: leaf.daysLeft } : { id: 'certDays', verdict: 'error' },
      { id: 'tls13', verdict: !tls || tls.versions['TLSv1.3'] === null ? 'error' : tls.versions['TLSv1.3'] ? 'pass' : 'warn' },
      { id: 'oldTls', verdict: !tls ? 'error' : tls.versions['TLSv1.1'] || tls.versions.TLSv1 ? 'fail' : tls.versions['TLSv1.1'] === null || tls.versions.TLSv1 === null ? 'error' : 'pass' },
    );
    if (http) {
      const header = (name: string) => http.security.find((h) => h.name === name)?.present ?? false;
      const present = http.security.filter((h) => h.present).length;
      const unlike = http.challenged || http.final.status >= 400;
      web.push(
        { id: 'redirect', verdict: http.httpsRedirect === null ? 'error' : http.httpsRedirect ? 'pass' : 'fail' },
        // An error or "are you human" page does not show what the real pages send.
        { id: 'hsts', verdict: header('strict-transport-security') ? 'pass' : unlike ? 'error' : 'warn' },
        { id: 'headers', verdict: unlike ? 'error' : present >= 4 ? 'pass' : present >= 2 ? 'warn' : 'fail', value: `${present} / ${http.security.length}` },
      );
    } else {
      web.push({ id: 'redirect', verdict: 'error' });
    }
    web.push({ id: 'ipv6', verdict: v6 === null ? 'error' : v6.length ? 'pass' : 'warn' }, { id: 'securityTxt', verdict: securityTxt && /contact:/i.test(securityTxt) ? 'pass' : 'warn' });
  }

  const dns: Item[] = [
    state === 'dnssec_broken' ? { id: 'dnssecBroken', verdict: 'fail' } : ds === null ? { id: 'dnssec', verdict: 'error' } : { id: 'dnssec', verdict: ds ? 'pass' : 'warn' },
    ns === null ? { id: 'nsCount', verdict: 'error' } : { id: 'nsCount', verdict: ns.length >= 2 ? 'pass' : 'warn', value: ns.length },
    ns === null ? { id: 'nsIpv6', verdict: 'error' } : { id: 'nsIpv6', verdict: await anyIpv6(ns.slice(0, 6)) },
    caa === null ? { id: 'caa', verdict: 'error' } : { id: 'caa', verdict: caa.length ? 'pass' : 'warn', value: caa.map((r) => /issue(?:wild)?\s+"?([^";\s]+)/.exec(r)?.[1]).filter((x, i, all) => x && all.indexOf(x) === i).join(', ') || null },
  ];

  const mailItems: Item[] = [];
  if (!mail) {
    mailItems.push({ id: 'spf', verdict: 'error' });
  } else {
    const receives = mail.mx.records.length > 0 && !mail.mx.nullMx;
    mailItems.push({ id: receives ? 'mx' : 'noMx', verdict: 'info', value: receives ? mail.mx.records.map((r) => r.host).join(', ') : null });
    const spf = spfStrength(mail.spf);
    // SPF and DMARC matter even without mail: they stop others sending as this domain.
    mailItems.push(
      { id: spf === 'broken' ? 'spfBroken' : 'spf', verdict: spf === 'good' ? 'pass' : spf === 'weak' ? 'warn' : 'fail', value: mail.spf?.record },
    );
    const policy = mail.dmarc?.policy ?? null;
    mailItems.push(policy === null ? { id: 'dmarc', verdict: 'fail' } : { id: 'dmarc', verdict: dmarcStrength(policy) === 'good' ? 'pass' : 'warn', value: policy });
    if (receives) {
      mailItems.push(
        { id: 'mtaSts', verdict: mail.mtaSts.enforced ? 'pass' : 'warn' },
        { id: 'tlsRpt', verdict: mail.tlsRpt ? 'pass' : 'warn' },
        { id: 'mxIpv6', verdict: await anyIpv6(mail.mx.records.slice(0, 4).map((r) => r.host)) },
        { id: mail.dkim.state === 'hidden' ? 'dkimHidden' : 'dkim', verdict: mail.dkim.state === 'found' ? 'pass' : mail.dkim.state === 'none' ? 'warn' : 'info', value: mail.dkim.found.length ? mail.dkim.found.map((d) => d.selector).join(', ') : null },
      );
    }
  }

  const sections: Section[] = [
    { id: 'web', items: web },
    { id: 'dns', items: dns },
    { id: 'mail', items: mailItems },
  ];
  return { domain, sections, score: score(sections.flatMap((s) => s.items)), scores: Object.fromEntries(sections.map((s) => [s.id, score(s.items)])) };
}

/** 0–100: pass counts 1, warn ½, fail 0; info and error do not count. */
function score(items: Item[]): number | null {
  const counted = items.filter((i) => i.verdict === 'pass' || i.verdict === 'warn' || i.verdict === 'fail');
  if (!counted.length) return null;
  const points = counted.reduce((sum, i) => sum + (i.verdict === 'pass' ? 1 : i.verdict === 'warn' ? 0.5 : 0), 0);
  return Math.round((points / counted.length) * 100);
}

export type CheckData = Awaited<ReturnType<typeof checkDomain>>;

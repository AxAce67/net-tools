import { dkimState, dmarcPolicy, isDkimKey, isWithdrawnKey } from '@/lib/mailPolicy';
import { doh, mustWork, mxOf, nameExists, only, txtValue } from './dns';
import { discard, readLimited, safeFetch } from './safeNet';
import { MAIL_PROVIDERS, SPF_SERVICES } from './stackRules';

// Email-related DNS of a domain: where mail goes (MX) and the records that
// tell other servers how to trust it (SPF, DKIM, DMARC, MTA-STS, TLS-RPT, BIMI).

// Names that the large mail services and common server software give their keys.
const DKIM_SELECTORS = [
  'default', 'google', 'selector1', 'selector2', 'k1', 'k2', 'k3', 'mail', 'dkim', 'dkim1', 's1', 's2', 'key1', 'key2', 'smtp', 'mx', 'email', 'x',
  'resend', 'sendgrid', 'mandrill', 'mailjet', 'mg', 'krs', 'pic', 'pm', 'amazonses', 'protonmail', 'protonmail2', 'protonmail3', 'fm1', 'fm2', 'fm3', 'sig1',
  'zoho', 'zmail', 'zohomail', 'zendesk1', 'zendesk2', 'mxvault', 'brevo1', 'brevo2', 'cf2024-1', '20230601', 'mta', 'dk', 's1024', 's2048',
];
const SPF_LOOKUP_LIMIT = 10;

const POLICY_LIMIT = 2000; // of an mta-sts.txt; real ones are a few lines

async function txt(name: string): Promise<string[]> {
  const result = await doh(name, 'TXT');
  return only(result, 'TXT').map((a) => txtValue(a.data));
}

function tags(record: string): Record<string, string> {
  return Object.fromEntries(
    record
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const i = part.indexOf('=');
        return i < 0 ? [part.toLowerCase(), ''] : [part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim()];
      }),
  );
}

/** DNS lookups an SPF check would make (RFC 7208 caps them at 10), following include/redirect. */
async function spfLookups(record: string, depth = 0, budget = { queries: 0 }): Promise<number> {
  let count = 0;
  for (const term of record.split(/\s+/).slice(1)) {
    const mechanism = term.replace(/^[+?~-]/, '').toLowerCase();
    // "a/24" and "mx/24" are a and mx with a prefix length.
    const [name, value] = mechanism.split(/[:=/]/, 2);
    if (!['include', 'a', 'mx', 'ptr', 'exists', 'redirect'].includes(name)) continue;
    count++;
    if ((name === 'include' || name === 'redirect') && value && depth < 4 && budget.queries < 20) {
      budget.queries++;
      const nested = (await txt(value).catch(() => [])).find(isSpf);
      if (nested) count += await spfLookups(nested, depth + 1, budget);
    }
  }
  return count;
}

const isSpf = (text: string) => /^v=spf1(\s|$)/i.test(text);

/** What a record says about everyone it does not list; without an "all", redirect= hands that to another domain. */
async function spfAll(record: string, depth = 0): Promise<string | null> {
  const all = /\s([+?~-]?)all\b/i.exec(record)?.[1];
  if (all !== undefined) return all;
  const target = /\sredirect=(\S+)/i.exec(record)?.[1];
  const next = target && depth < 4 ? (await txt(target).catch(() => [])).find(isSpf) : undefined;
  return next ? spfAll(next, depth + 1) : null;
}

/** The services a record lets send mail, by name where we know them. */
function spfServices(record: string): string[] {
  const domains = [...record.matchAll(/\s[+?~-]?(?:include:|redirect=)(\S+)/gi)].map((m) => m[1].toLowerCase());
  return [...new Set(domains.map((name) => [...SPF_SERVICES, ...MAIL_PROVIDERS].find(([pattern]) => pattern.test(name))?.[1] ?? name))];
}

/** The DMARC record that applies: the domain's own, else that of the nearest parent that has one. */
async function dmarcOf(domain: string) {
  for (let name = domain; name.includes('.'); name = name.slice(name.indexOf('.') + 1)) {
    const records = (await txt(`_dmarc.${name}`)).filter((t) => /^v=DMARC1/i.test(t));
    if (records.length > 1) return null; // receivers ignore them all
    if (records.length) {
      const parsed = tags(records[0]);
      return { record: records[0], from: name, tags: parsed, policy: dmarcPolicy(parsed, name !== domain) };
    }
  }
  return null;
}

export async function checkMail(domain: string, extraSelector: string | null) {
  await mustWork(domain);
  const [mxRecords, rootTxt, dmarc, mtaSts, tlsRpt, bimi] = await Promise.all([
    mxOf(domain),
    txt(domain),
    dmarcOf(domain),
    txt(`_mta-sts.${domain}`),
    txt(`_smtp._tls.${domain}`),
    txt(`default._bimi.${domain}`),
  ]);

  const nullMx = mxRecords.length === 1 && mxRecords[0].host === '';

  const spfRecords = rootTxt.filter(isSpf);
  const spf = spfRecords.length
    ? {
        record: spfRecords[0],
        count: spfRecords.length,
        records: spfRecords,
        all: await spfAll(spfRecords[0]),
        services: spfServices(spfRecords[0]),
        lookups: await spfLookups(spfRecords[0]),
        limit: SPF_LOOKUP_LIMIT,
      }
    : null;

  const selectors = [...new Set([...(extraSelector ? [extraSelector] : []), ...DKIM_SELECTORS])];
  // Proof that nothing is at or below `_domainkey` leaves nothing to guess.
  const keysExist = await nameExists(`_domainkey.${domain}`).catch(() => null);
  const under = (selector: string) => txt(`${selector}._domainkey.${domain}`).catch(() => []);
  // What a name nobody uses gets as an answer is no finding under any other name.
  const forAnyName = keysExist === false ? [] : await under(`x${crypto.randomUUID().slice(0, 8)}`);
  const dkim = keysExist === false ? [] : (
    await Promise.all(
      selectors.map(async (selector) => {
        const record = (await under(selector)).find((text) => isDkimKey(text) && !forAnyName.includes(text));
        return record ? { selector, record } : null;
      }),
    )
  ).filter((found) => found !== null);

  let mtaStsPolicy: string | null = null;
  if (mtaSts.some((t) => /^v=STSv1/i.test(t))) {
    try {
      const response = await safeFetch(new URL(`https://mta-sts.${domain}/.well-known/mta-sts.txt`), { timeoutMs: 6_000 });
      if (response.ok) mtaStsPolicy = await readLimited(response, POLICY_LIMIT);
      else await discard(response);
    } catch {
      mtaStsPolicy = null;
    }
  }

  return {
    domain,
    mx: { records: nullMx ? [] : mxRecords, nullMx },
    spf,
    dmarc,
    dkim: { found: dkim, checked: selectors.length, state: dkimState(dkim.length > 0, keysExist, forAnyName.some(isWithdrawnKey)) },
    // Only "enforce" makes senders insist on encryption; without the policy file the record does nothing.
    mtaSts: { record: mtaSts.find((t) => /^v=STSv1/i.test(t)) ?? null, policy: mtaStsPolicy, enforced: /^mode:\s*enforce\s*$/im.test(mtaStsPolicy ?? '') },
    tlsRpt: tlsRpt.find((t) => /^v=TLSRPTv1/i.test(t)) ?? null,
    bimi: bimi.find((t) => /^v=BIMI1/i.test(t)) ?? null,
  };
}

export type MailData = Awaited<ReturnType<typeof checkMail>>;

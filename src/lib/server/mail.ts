import { doh, mxOf, only, txtValue, zoneOf } from './dns';
import { discard, readLimited, safeFetch } from './safeNet';

// Email-related DNS of a domain: where mail goes (MX) and the records that
// tell other servers how to trust it (SPF, DKIM, DMARC, MTA-STS, TLS-RPT, BIMI).

const DKIM_SELECTORS = ['default', 'google', 'selector1', 'selector2', 'k1', 'k2', 'mail', 'dkim', 's1', 's2', 'smtp', 'mx', 'resend', 'sendgrid', 'mandrill', 'amazonses', 'protonmail', 'fm1', 'zoho'];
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
      const nested = (await txt(value).catch(() => [])).find((t) => /^v=spf1(\s|$)/i.test(t));
      if (nested) count += await spfLookups(nested, depth + 1, budget);
    }
  }
  return count;
}

export async function checkMail(domain: string, extraSelector: string | null) {
  const [mxRecords, rootTxt, dmarcOwn, mtaSts, tlsRpt, bimi] = await Promise.all([
    mxOf(domain),
    txt(domain),
    txt(`_dmarc.${domain}`),
    txt(`_mta-sts.${domain}`),
    txt(`_smtp._tls.${domain}`),
    txt(`default._bimi.${domain}`),
  ]);

  const nullMx = mxRecords.length === 1 && mxRecords[0].host === '';

  const spfRecords = rootTxt.filter((t) => /^v=spf1(\s|$)/i.test(t));
  const spf = spfRecords.length
    ? {
        record: spfRecords[0],
        count: spfRecords.length,
        all: /\s([+?~-]?)all\b/i.exec(spfRecords[0])?.[1] ?? null,
        lookups: await spfLookups(spfRecords[0]),
        limit: SPF_LOOKUP_LIMIT,
      }
    : null;

  // Without its own _dmarc record, a subdomain falls under its organisational domain.
  let dmarcRecord = dmarcOwn.find((t) => /^v=DMARC1/i.test(t)) ?? null;
  let dmarcFrom = domain;
  if (!dmarcRecord) {
    const zone = await zoneOf(domain);
    if (zone !== domain) {
      dmarcRecord = (await txt(`_dmarc.${zone}`)).find((t) => /^v=DMARC1/i.test(t)) ?? null;
      dmarcFrom = zone;
    }
  }

  const selectors = [...new Set([...(extraSelector ? [extraSelector] : []), ...DKIM_SELECTORS])];
  const dkim = (
    await Promise.all(
      selectors.map(async (selector) => {
        const record = (await txt(`${selector}._domainkey.${domain}`).catch(() => [])).find((t) => /(^|;)\s*(v=DKIM1|p=)/i.test(t));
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
    dmarc: dmarcRecord ? { record: dmarcRecord, from: dmarcFrom, tags: tags(dmarcRecord) } : null,
    dkim: { found: dkim, checked: selectors.length },
    mtaSts: { record: mtaSts.find((t) => /^v=STSv1/i.test(t)) ?? null, policy: mtaStsPolicy },
    tlsRpt: tlsRpt.find((t) => /^v=TLSRPTv1/i.test(t)) ?? null,
    bimi: bimi.find((t) => /^v=BIMI1/i.test(t)) ?? null,
  };
}

export type MailData = Awaited<ReturnType<typeof checkMail>>;

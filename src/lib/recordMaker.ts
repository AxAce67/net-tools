import { parseAddress } from './ip.ts';

// Writes the SPF and DMARC records a domain should publish, starting from
// what it publishes now, so that nothing the owner set up gets lost.

/** Services that send mail for a domain, and what their manuals say to include. */
export const SENDERS: { id: string; name: string; include: string; /** Their mail servers, to preselect the one in use. */ mx?: RegExp }[] = [
  { id: 'google', name: 'Google Workspace', include: '_spf.google.com', mx: /(^|\.)google(mail)?\.com$/ },
  { id: 'microsoft', name: 'Microsoft 365', include: 'spf.protection.outlook.com', mx: /\.protection\.outlook\.com$|\.mx\.microsoft$/ },
  { id: 'icloud', name: 'iCloud', include: 'icloud.com', mx: /\.mail\.icloud\.com$/ },
  { id: 'zoho', name: 'Zoho Mail', include: 'zohomail.com', mx: /(^|\.)zoho(mail)?\.[a-z.]+$/ },
  { id: 'proton', name: 'Proton Mail', include: '_spf.protonmail.ch', mx: /\.protonmail\.ch$/ },
  { id: 'fastmail', name: 'Fastmail', include: 'spf.messagingengine.com', mx: /\.messagingengine\.com$/ },
  { id: 'cloudflare', name: 'Cloudflare Email Routing', include: '_spf.mx.cloudflare.net', mx: /\.mx\.cloudflare\.net$/ },
  { id: 'xserver', name: 'Xserver', include: 'spf.sender.xserver.jp', mx: /\.xserver\.jp$/ },
  { id: 'lolipop', name: 'Lolipop', include: '_spf.lolipop.jp', mx: /\.lolipop\.jp$/ },
  { id: 'sendgrid', name: 'SendGrid', include: 'sendgrid.net' },
  { id: 'mailgun', name: 'Mailgun', include: 'mailgun.org' },
  { id: 'brevo', name: 'Brevo', include: 'spf.brevo.com' },
  { id: 'mailchimp', name: 'Mailchimp', include: 'servers.mcsv.net' },
];

const includeOf = (term: string) => /^\+?include:(.+)$/i.exec(term)?.[1].toLowerCase();

/** What the present records allow, without the closing "all"; redirect= becomes an include, as an "all" would switch it off. */
function termsOf(records: string[]): string[] {
  const terms = records.flatMap((record) => record.trim().split(/\s+/).slice(1));
  return [...new Set(terms.filter((term) => !/^[+?~-]?all$/i.test(term)).map((term) => term.replace(/^redirect=/i, 'include:')))];
}

/** The services to tick at first: those in the record, or else the one that receives the domain's mail. */
export function sendersOf(records: string[], mxHosts: string[]): string[] {
  const included = new Set(termsOf(records).map(includeOf));
  if (records.length) return SENDERS.filter((s) => included.has(s.include)).map((s) => s.id);
  return SENDERS.filter((s) => mxHosts.some((host) => s.mx?.test(host))).map((s) => s.id);
}

/** Addresses typed into one box, and what in it is not an address. */
export function parseServers(text: string): { terms: string[]; wrong: string[] } {
  const terms: string[] = [];
  const wrong: string[] = [];
  for (const word of text.split(/[\s,、]+/).filter(Boolean)) {
    const [ip, length, extra] = word.split('/');
    const address = parseAddress(ip);
    const fits = address && extra === undefined && (length === undefined || (/^\d{1,3}$/.test(length) && Number(length) <= (address.family === 4 ? 32 : 128)));
    if (fits) terms.push(`ip${address.family}:${word}`);
    else wrong.push(word);
  }
  return { terms, wrong };
}

/** One SPF record. With nobody allowed to send it is "v=spf1 -all": this domain sends no mail. */
export function spfRecord(records: string[], senders: string[], servers: string[], strict: boolean): string {
  const known = new Set(SENDERS.map((s) => s.include));
  const kept = termsOf(records).filter((term) => !known.has(includeOf(term) ?? ''));
  const terms = [...new Set([...kept, ...SENDERS.filter((s) => senders.includes(s.id)).map((s) => `include:${s.include}`), ...servers])];
  return ['v=spf1', ...terms, strict || !terms.length ? '-all' : '~all'].join(' ');
}

export const isMailbox = (text: string) => /^[^\s@,;!:?]+@[^\s@,;!:?]+\.[^\s@,;!:?]+$/.test(text);

/** A DMARC record with this policy; the other settings of the present one stay. An empty `reports` asks for none. */
export function dmarcRecord(present: Record<string, string>, policy: string, reports: string): string {
  const rest = Object.entries(present).filter(([tag]) => !['v', 'p', 'rua'].includes(tag));
  return ['v=DMARC1', `p=${policy}`, ...(reports ? [`rua=${reports.split(',').map((to) => to.trim()).filter(Boolean).map((to) => (/^[a-z]+:/i.test(to) ? to : `mailto:${to}`)).join(',')}`] : []), ...rest.map(([tag, value]) => `${tag}=${value}`)].join('; ');
}

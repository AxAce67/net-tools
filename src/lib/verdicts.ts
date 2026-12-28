import type { Dictionary } from '../i18n/ja.ts';
import type { Locale } from '../i18n/locales.ts';
import { fill } from '../i18n/text.ts';
import type { DnsData } from './server/dnsCheck.ts';
import type { CheckData } from './server/siteCheck.ts';
import type { SmtpData } from './server/smtp.ts';

// How answers are judged and worded, for the pages and the command line alike.

export type Tone = 'good' | 'warn' | 'bad' | 'neutral';
/** True: fine; null: worth fixing; false: a problem; info: neither. */
export type Ok = boolean | null | 'info';

/** Do all resolvers and name servers that answered agree? */
export function dnsConsistent(data: Extract<DnsData, { kind: 'domain' }>): boolean {
  const answers = [...data.compare, ...data.authoritative].filter((r) => !r.error).map((r) => `${r.a.join(',')}|${r.aaaa.join(',')}`);
  return answers.every((a) => a === answers[0]);
}

export function rpkiTone(status: string | null): Tone {
  return status === 'valid' ? 'good' : status === 'unknown' || status === null ? 'warn' : 'bad';
}

export const expiryTone = (days: number | null): Tone => (days === null ? 'neutral' : days > 30 ? 'good' : days >= 0 ? 'warn' : 'bad');

export type CheckItem = CheckData['sections'][number]['items'][number];

const OK: Record<CheckItem['verdict'], Ok> = { pass: true, warn: null, fail: false, info: 'info', error: 'info' };
/** Worth having, but nothing is wrong without them. */
export const OPTIONAL = new Set(['ipv6', 'securityTxt', 'dnssec', 'nsIpv6', 'caa', 'mtaSts', 'tlsRpt', 'mxIpv6']);

export const checkMark = (item: CheckItem): Ok => (item.verdict === 'warn' && OPTIONAL.has(item.id) ? 'info' : OK[item.verdict]);
export const scoreTone = (score: number | null): Tone => (score === null ? 'neutral' : score >= 75 ? 'good' : score >= 50 ? 'warn' : 'bad');

export function gradeOf(score: number | null, { grades }: Dictionary['lookup']['check']): string {
  return score === null ? '' : score >= 90 ? grades.great : score >= 75 ? grades.good : score >= 50 ? grades.fair : grades.poor;
}

/** What to fix, problems before warnings, and what would only be nice to have. */
export function checkLists(data: CheckData) {
  const items = data.sections.flatMap((section) => section.items);
  const open = [...items.filter((i) => i.verdict === 'fail'), ...items.filter((i) => i.verdict === 'warn')];
  return { items, todo: open.filter((i) => !OPTIONAL.has(i.id)), optional: open.filter((i) => OPTIONAL.has(i.id)) };
}

export function checkText(item: CheckItem, t: Dictionary['lookup']): { label: string; value: string } {
  const entry = (t.check.items as Record<string, { label: string } & Partial<Record<CheckItem['verdict'], string>>>)[item.id];
  const sentence = item.verdict === 'error' ? t.check.error : (entry?.[item.verdict] ?? entry?.pass ?? '');
  // Without a detail to show, its brackets go too: "… (issued by {value})".
  const template = item.value === undefined || item.value === null || item.value === '' ? sentence.replace(/ ?[（(][^（()）]*\{value\}[）)]/, '') : sentence;
  const value = item.id === 'https' ? (t.ssl.errors[item.value ?? ''] ?? item.value) : item.value;
  return { label: entry?.label ?? item.id, value: fill(template, { value: value ?? '' }) };
}

// Japanese companies, as they call themselves in English.
const ENGLISH_NAMES: Record<string, string> = {
  'お名前.com': 'Onamae.com',
  'エックスサーバー': 'Xserver',
  'さくらインターネット': 'SAKURA internet',
  'さくらのメール': 'SAKURA internet mail',
  'バリュードメイン': 'Value Domain',
};
export const companyName = (name: string, locale: Locale) => (locale === 'en' ? (ENGLISH_NAMES[name] ?? name) : name);

/** Is mail encrypted on its way to these servers? Says so only as far as it was seen. */
export function smtpVerdict(servers: SmtpData['servers'], s: Dictionary['lookup']['smtp']): { tone: Tone; headline: string } {
  const known = servers.filter((server) => server.state !== 'unknown');
  const good = known.filter((server) => server.state === 'encrypted');
  if (!known.length) return { tone: 'neutral', headline: s.nobody };
  if (good.length < known.length) return { tone: 'warn', headline: fill(s.someGood, { n: good.length, total: known.length }) };
  if (good.some((server) => !server.certificate?.trusted)) return { tone: 'neutral', headline: s.goodButCertificate };
  return known.length < servers.length ? { tone: 'neutral', headline: fill(s.knownGood, { n: good.length, total: servers.length }) } : { tone: 'good', headline: s.allGood };
}

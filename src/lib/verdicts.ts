import type { Dictionary } from '../i18n/ja.ts';
import type { Locale } from '../i18n/locales.ts';
import { fill, listText, withNote } from '../i18n/text.ts';
import { AGENTS } from './agents.ts';
import { average } from './routeMap.ts';
import type { PingData, PropagationData } from './server/measure.ts';
import type { DnsData } from './server/dnsCheck.ts';
import type { CheckData } from './server/siteCheck.ts';
import type { SmtpData } from './server/smtp.ts';
import type { StackData } from './server/stack.ts';

// How answers are judged and worded, for the pages and the command line alike.

export type Tone = 'good' | 'warn' | 'bad' | 'neutral';
/** True: fine; null: worth fixing; false: a problem; info: neither. */
export type Ok = boolean | null | 'info';

type AddressReply = { error?: string; a: string[]; aaaa: string[] };

export function dnsConsistent(replies: AddressReply[]): boolean | null {
  const answers = replies.filter((r) => !r.error).map((r) => JSON.stringify([[...r.a].sort(), [...r.aaaa].sort()]));
  return answers.length < 2 ? null : answers.every((a) => a === answers[0]);
}

export function dnsVerdict(data: Extract<DnsData, { kind: 'domain' }>, t: Dictionary['lookup'], locale: Locale, unknown: string) {
  const d = t.dns;
  const { records, dnssec: { signed, validated, broken } } = data;
  const addresses = [...(records.A ?? []), ...(records.AAAA ?? [])].map((a) => a.data);
  const replies = [...data.compare, ...data.authoritative];
  const consistent = dnsConsistent(replies);
  const answered = replies.filter((r) => !r.error).length;
  const comparison = consistent === null ? d.insufficient : consistent ? d.same : d.differs;
  const missing = data.status === 'NXDOMAIN' && data.statuses.AAAA === 'NXDOMAIN';
  const failed = records.A === null || records.AAAA === null;
  const empty = missing ? t.errors.unknown_name : failed ? t.errors.dns_failed : d.noAddress;
  const checks: { ok: Ok; label: string; value: string }[] = [
    {
      ok: signed && validated !== null ? validated : 'info',
      label: d.dnssec,
      value: signed === null ? unknown : signed ? listText(locale, [d.signed, validated === null ? unknown : validated ? d.validated : d.notValidated]) : d.unsigned,
    },
    { ok: consistent && answered === replies.length ? true : 'info', label: d.compare, value: withNote(locale, comparison, `${answered} / ${replies.length}`) },
  ];
  return {
    tone: broken ? 'bad' as const : failed ? 'warn' as const : undefined,
    headline: broken ? d.broken : addresses[0] ?? empty,
    note: broken ? d.brokenNote : addresses.length > 1 ? fill(d.moreAddresses, { domain: data.domain, count: addresses.length - 1 }) : addresses.length ? fill(d.address, { domain: data.domain }) : undefined,
    checks: !broken && Object.values(records).some((answers) => answers?.length) ? checks : [],
  };
}

type MeasureText = Dictionary['lookup']['measure'];

export function pingVerdict(results: PingData['results'], m: MeasureText, regions: Dictionary['common']['regions']) {
  const measured = results.filter((r) => !r.error && r.times);
  const replies = measured.flatMap((r) => {
    const avg = average(r.times);
    return avg === null ? [] : [{ region: r.region, avg }];
  });
  const fastest = replies.sort((a, b) => a.avg - b.avg)[0];
  const partial = measured.length < AGENTS.length;
  const lost = measured.some((r) => r.sent !== r.received);
  if (!measured.length) return { tone: 'warn' as const, headline: m.failed, note: undefined };
  if (!fastest) return { tone: partial ? 'warn' as const : 'bad' as const, headline: partial ? m.partialSilent : m.reachNone, note: m.silent };
  return {
    tone: partial || lost || replies.length < measured.length ? 'warn' as const : 'good' as const,
    headline: replies.length < measured.length ? m.reachSome : partial ? m.reachMeasured : lost ? m.reachLoss : m.reachAll,
    note: fill(m.fastest, { region: regions[fastest.region], ms: fastest.avg.toFixed(1) }),
  };
}

export function pingStats(r: PingData['results'][number], m: MeasureText) {
  if (r.error || !r.sent || !r.times) return [];
  return [
    fill(m.received, { received: r.times.length, sent: r.sent }),
    ...(r.lossPct != null ? [`${m.loss} ${Number(r.lossPct.toFixed(1))}%`] : []),
    ...(r.medianMs != null ? [`${m.median} ${r.medianMs.toFixed(2)} ms`] : []),
    ...(r.jitterMs != null ? [`${m.jitter} ${r.jitterMs.toFixed(2)} ms`] : []),
    ...(r.times.length ? [`${m.min} ${Math.min(...r.times).toFixed(1)} ms`, `${m.max} ${Math.max(...r.times).toFixed(1)} ms`] : []),
  ];
}

export function propagationVerdict(results: PropagationData['results'], m: Dictionary['lookup']['measure']) {
  const answered = results.filter((r) => !r.error && r.values);
  const keys = new Set(answered.map((r) => JSON.stringify([r.rcode, [...r.values!].sort()])));
  if (!answered.length) return { tone: 'warn', headline: m.failed } as const;
  if (answered.length === 1) return { tone: 'warn', headline: m.oneAnswer } as const;
  if (keys.size > 1) return { tone: 'warn', headline: m.differs, note: m.differsNote } as const;
  if (answered.length < results.length) return { tone: 'warn', headline: m.sameMeasured } as const;
  if (!answered[0].values?.length) return { tone: 'neutral', headline: m.noRecords } as const;
  return { tone: 'good', headline: m.same, note: m.sameNote } as const;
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
  'ムームードメイン': 'Muumuu Domain',
  'ムームーメール': 'Muumuu Mail',
  'スタードメイン': 'Star Domain',
  'ロリポップ！': 'Lolipop!',
  'ヘテムル': 'heteml',
  'コアサーバー': 'CORESERVER',
  'さくらの VPS': 'SAKURA VPS',
  'IIJ DNS プラットフォーム': 'IIJ DNS Platform Service',
  'IDCF クラウド': 'IDCF Cloud',
  'IIJ セキュア MX': 'IIJ Secure MX',
  'はてなブログ': 'Hatena Blog',
  'カラーミーショップ': 'Color Me Shop',
  'ペライチ': 'Peraichi',
  'Yahoo! JAPAN 広告': 'Yahoo! JAPAN Ads',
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

/** The issuer of a certificate, by the company's name where it is not in the certificate's own: "Let's Encrypt (YE1)". */
export const issuerName = ({ issuer, authority }: { issuer: string; authority?: string | null }, locale: Locale) => (authority && !issuer.toLowerCase().includes(authority.toLowerCase()) ? withNote(locale, authority, issuer) : issuer);

/** Who runs a domain's DNS or mail: the company where we know it, else whose name and network the server has. */
export function runBy(kind: 'dns' | 'mail', data: StackData, s: Dictionary['lookup']['stack'], locale: Locale): string {
  const known = data.findings.filter((f) => f.category === kind).map((f) => companyName(f.name, locale));
  if (known.length) return known.join(', ');
  if (kind === 'mail' && data.mailServers && !data.mailServers.length) return s.noMail;
  const server = kind === 'dns' ? data.dnsServer : data.mailServer;
  if (!server) return s.unknown;
  return withNote(locale, server.own ? s.own : server.host, server.own ? [server.host, server.org].filter(Boolean).join(' / ') : server.org);
}

/** A mixed MX or NS category still has some AAAA records, even when no category is complete. */
export function ipv6Verdict(items: { ok: Ok }[], x: Dictionary['lookup']['ipv6']) {
  const counted = items.filter((item) => item.ok !== 'info');
  const good = counted.filter((item) => item.ok === true).length;
  const partial = good > 0 || counted.some((item) => item.ok === null);
  const complete = counted.length > 0 && good === counted.length;
  return {
    tone: (complete ? 'good' : partial ? 'warn' : 'bad') as Tone,
    headline: complete ? x.all : partial ? x.part : x.nothing,
    note: fill(x.outOf, { n: good, total: counted.length }),
  };
}

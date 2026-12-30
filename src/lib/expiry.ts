import { kindOf } from './query.ts';

export const domainLimit = 20;
export type CertificateDate = { host: string; expires: number; issuer: string; checked: number; problem: boolean; failed?: number };

export function domainName(input: string) {
  const text = input.trim();
  if (!text || text.length > 300 || /[\s/?#@:＊*%\\]/.test(text) || kindOf(text) !== 'domain') return null;
  const host = new URL('https://' + text).hostname.replace(/\.$/, '');
  return host.length <= 253 && host.split('.').every((label) => label.length <= 63) ? host : null;
}
const dateValue = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 253402300800000;
export function readDates(raw: string | null) {
  const entries = new Map<string, CertificateDate>();
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    if (Array.isArray(list))
      for (const v of list) {
        if (
          !v ||
          typeof v.host !== 'string' ||
          domainName(v.host) !== v.host ||
          !dateValue(v.expires) ||
          !dateValue(v.checked) ||
          typeof v.issuer !== 'string' ||
          typeof v.problem !== 'boolean'
        )
          continue;
        entries.set(v.host, {
          host: v.host,
          expires: v.expires,
          checked: v.checked,
          issuer: v.issuer.slice(0, 200),
          problem: v.problem,
          failed: dateValue(v.failed) ? v.failed : undefined,
        });
        if (entries.size >= domainLimit) break;
      }
  } catch {
    return [];
  }
  return [...entries.values()].sort((a, b) => a.expires - b.expires);
}
export const day = 86400000;
export function expiryStatus(expires: number, now: number) {
  const remaining = expires - now;
  return remaining <= 0 ? 'expired' : remaining <= 7 * day ? 'urgent' : remaining <= 30 * day ? 'soon' : 'later';
}
export function calendar(row: CertificateDate) {
  const stamp = (ms: number) =>
    new Date(ms)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d+Z$/, 'Z');
  const summary = 'TLS certificate expires - ' + row.host;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//net.aki.sh//TLS//EN',
    'BEGIN:VEVENT',
    'UID:' + row.host + '@net.aki.sh',
    'DTSTAMP:' + stamp(row.checked),
    'DTSTART:' + stamp(row.expires),
    'DURATION:PT15M',
    'SUMMARY:' + summary,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-P7D',
    'DESCRIPTION:' + summary,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map((line) => line.replace(/(.{72})(?=.)/g, '$1\r\n '))
    .join('\r\n');
}

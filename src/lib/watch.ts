import { domainName, day } from './expiry.ts';
export type Sample = { time: number; dns: string[]; domain: string | null; tls: string | null; errors: string[] };
export type Watch = { host: string; log: Sample[] };
export function watches(raw: string | null): Watch[] {
  try {
    const list = JSON.parse(raw || '[]');
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (w) =>
          w &&
          typeof w.host === 'string' &&
          domainName(w.host) === w.host &&
          Array.isArray(w.log) &&
          w.log.every(
            (s: Sample) =>
              s &&
              Number.isFinite(s.time) &&
              [s.domain, s.tls].every((d) => d === null || typeof d === 'string') &&
              [s.dns, s.errors].every((a) => Array.isArray(a) && a.every((i) => typeof i === 'string')),
          ),
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}
export function report(before: Sample | undefined, now: Sample) {
  const removed = before && !now.errors.includes('DNS') ? before.dns.filter((x) => !now.dns.includes(x)) : [];
  const added = before && !now.errors.includes('DNS') ? now.dns.filter((x) => !before.dns.includes(x)) : [];
  const due = (s: Sample, k: 'domain' | 'tls') => (s[k] ? Math.ceil((Date.parse(s[k]) - s.time) / day) : Infinity);
  const events = [...removed.map((x) => '− ' + x), ...added.map((x) => '+ ' + x)];
  for (const k of ['domain', 'tls'] as const) {
    if (before && now[k] && before[k] && now[k] !== before[k]) events.push(k + ' · ' + before[k] + ' → ' + now[k]);
    const days = due(now, k);
    if (days <= 30 && (!before || [30, 7, 0].some((v) => days <= v && due(before, k) > v))) events.push(k + ' · ' + days + 'd');
  }
  for (const code of now.errors) if (!before?.errors.includes(code)) events.push('⚠ ' + code);
  for (const code of before?.errors ?? []) if (!now.errors.includes(code)) events.push('✓ ' + code);
  return events;
}

import type { DiagnosticData } from './diagnostics.ts';
export function sample(
  dns: DiagnosticData['dns'] | null,
  whois: DiagnosticData['whois'] | null,
  ssl: DiagnosticData['ssl'] | null,
  last?: Sample,
) {
  const errors: string[] = [];
  const result = whois?.result;
  const domain = result?.kind === 'domain' ? (result.source === 'rdap' ? result.events.expiration : result.fields.expires) : null;
  const tls = ssl?.chain[0]?.validTo;
  if (!domain) errors.push('WHOIS');
  if (!tls) errors.push('TLS');
  else if (ssl && (!ssl.authorized || ssl.revoked)) errors.push('TLS !');
  const records = dns?.kind === 'domain' ? dns.records : null;
  const types = ['A', 'AAAA', 'NS', 'CNAME', 'MX', 'CAA', 'TXT'];
  const valid = records && types.every((k) => Array.isArray(records[k]));
  if (!valid) errors.push('DNS');
  return {
    time: Date.now(),
    domain: domain || last?.domain || null,
    tls: tls || last?.tls || null,
    errors,
    dns: valid ? types.flatMap((k) => records[k]?.map((r) => k + ' ' + r.data) ?? []).sort() : (last?.dns ?? []),
  } satisfies Sample;
}

import { domainName } from './expiry.ts';
import { validChecks, type Checks, type Target } from './monitor.ts';

export type Policy = {
  failures: number;
  recoveries: number;
  timeout: number;
  goal: number;
  sla?: number;
  priority: number;
  minimum: number;
  start: number;
  end: number;
  events: 'all' | 'incidents';
};
export const defaults: Policy = {
  failures: 2,
  recoveries: 1,
  timeout: 0,
  goal: 99.9,
  sla: 99.9,
  priority: 2,
  minimum: 1,
  start: 0,
  end: 0,
  events: 'all',
};
const within = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
export function validPolicy(p: Policy) {
  return (
    !!p &&
    Object.keys(p).every((k) => Object.hasOwn(defaults, k)) &&
    within(p.failures, 1, 10) &&
    within(p.recoveries, 1, 10) &&
    within(p.timeout, 0, 30) &&
    within(p.start, 0, 23) &&
    within(p.end, 0, 23) &&
    within(p.priority, 1, 3) &&
    within(p.minimum, 1, 3) &&
    Number.isFinite(p.goal) &&
    p.goal >= 90 &&
    p.goal <= 100 &&
    (p.sla === undefined || (Number.isFinite(p.sla) && p.sla >= 90 && p.sla <= 100)) &&
    ['all', 'incidents'].includes(p.events)
  );
}
export function objective(good: number, total: number, goal: number, days: number) {
  const allowed = (days * 1440 * (100 - goal)) / 100;
  const rate = total ? (100 * good) / total : null;
  return {
    allowed,
    rate,
    met: rate === null ? null : rate >= goal,
    remaining: rate === null ? null : allowed - (days * 1440 * (total - good)) / total,
  };
}
export type Point = { at: string; ms: number | null; total: number; failed: number; failure: string | null };
export type Trend = { points: Point[]; p50: number | null; p95: number | null; p99: number | null; count: number };
export const baseCheck: Checks = { mode: 'https', path: '/', port: 443, keyword: '', json: '', expected: '', threshold: 0 };
export const transferFields = ['host', 'minutes', 'label', 'group_name', 'tags', 'checks', 'policy'] as const;
export function definition(t: Target) {
  const c = t.checks?.mode ? t.checks : baseCheck;
  return {
    host: t.host,
    minutes: t.minutes,
    label: t.label || '',
    group_name: t.group_name || '',
    tags: t.tags || '',
    checks: c,
    policy: { ...defaults, ...t.policy },
  };
}
export function validateDefinition(row: ReturnType<typeof definition>) {
  if (
    !row ||
    typeof row.host !== 'string' ||
    !domainName(row.host) ||
    ![1, 5, 15, 60].includes(row.minutes) ||
    !validChecks(row.checks) ||
    Object.keys(row.checks).some(
      (k) =>
        !['mode', 'record', 'path', 'port', 'keyword', 'json', 'expected', 'threshold', 'code', 'header', 'headerValue'].includes(k),
    ) ||
    !validPolicy(row.policy)
  )
    return false;
  return [row.label, row.group_name, row.tags].every(
    (v, i) => typeof v === 'string' && v.length <= [64, 40, 100][i] && !/[\r\n]/.test(v),
  );
}
export function downloadConfig(targets: Target[], csv: boolean) {
  const rows = targets.map(definition);
  if (!csv) return JSON.stringify(rows, null, 2);
  return [
    transferFields.join(','),
    ...rows.map((row) =>
      transferFields
        .map((key) => {
          const v = row[key];
          const text = typeof v === 'object' ? JSON.stringify(v) : String(v);
          return '"' + (/^[\s]*[=+@'-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
        })
        .join(','),
    ),
  ].join('\r\n');
}
export function readConfig(text: string) {
  const raw = text.trim();
  if (raw.length > 60000) throw Error();
  if (raw.startsWith('[')) return JSON.parse(raw);
  const [header, ...lines] = raw.split(/\r?\n/);
  if (header !== transferFields.join(',')) throw Error();
  return lines.map((line) => {
    const values: string[] = [];
    let rest = line + ',';
    while (rest) {
      const part = /^(?:"((?:[^"]|"")*)"|([^",]*)),/.exec(rest);
      if (!part) throw Error();
      values.push((part[1] ?? part[2]).replaceAll('""', '"').replace(/^'(?=\s*[=+@'-])/, ''));
      rest = rest.slice(part[0].length);
    }
    if (values.length !== transferFields.length) throw Error();
    const [host, minutes, label, group_name, tags, checks, policy] = values;
    return { host, minutes: Number(minutes), label, group_name, tags, checks: JSON.parse(checks), policy: JSON.parse(policy) };
  });
}

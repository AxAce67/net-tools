import type { Policy } from './monitorOps.ts';
import { day } from './expiry.ts';

import type { Region } from './agents.ts';
export type Probe = { region: Region; status: number | null; ms: number | null; available: boolean };
export type Reading = {
  failure?: string;
  consecutiveFailures?: number;
  consecutiveSuccesses?: number;
  info?: string;
  uncertain?: boolean;
  expectedMatch?: boolean;
  protocol?: string;
  regions?: Probe[];
  at: number;
  status: number | null;
  ms: number | null;
  dns: string[] | null;
  tls: number | null;
  domain: number | null;
};
export type Health = 'pending' | 'up' | 'suspect' | 'down';
export type EventKind = 'reminder' | 'down' | 'recovered' | 'dns' | 'tls' | 'domain';
export type Notice = { kind: EventKind; detail: string };
export type Snapshot = Reading & { health: Health };
export type Target = Operations & {
  policy?: Partial<Policy>;
  upstream?: string | null;
  requested?: string;
  id: string;
  host: string;
  minutes: number;
  paused: boolean;
  notify: boolean;
  publication: string | null;
  channels: ('discord' | 'webhook')[];
  latest: Snapshot | null;
  days: { date: string; total: number; good: number; ms: number | null }[];
  events: (Notice & {
    suppressed?: string;
    id: string;
    channels: Record<string, string>;
    at: number;
    delivery: 'sent' | 'pending' | 'failed' | 'off';
  })[];
};
export type Dashboard = {
  audit?: { at: string; actor: string; action: string; subject: string }[];
  shifts?: { id: string; member: string; starts: string; ends: string }[];
  weekly?: boolean;
  escalation?: number;
  vapid?: string;
  logins?: { at: string; device: string }[];
  status_title?: string;
  status_color?: string;
  usage?: { id: string; label: string; scope: string; created: string; calls: number; last: string | null }[];
  backup?: string;
  admin?: { accounts: number; monitors: number; incidents: number; overdue: number; queued: number };

  pending?: boolean;
  name?: string;
  mfa?: boolean;
  providers?: string[];
  linked?: string[];
  keys?: { id: string; created: string }[];
  devices?: { id: string; device: string; expires: string; current: boolean }[];
  standby?: string;
  invitations?: { owner: string; role: string; expires: string }[];
  outgoing?: { email: string; role: string; expires: string }[];
  members?: { email: string; role: string }[];
  teams?: { owner: string; role: string }[];
  workspace?: string;
  role?: string;
  apiKey?: boolean;
  worker?: string;
  secret?: string;
  email: string | null;
  targets: Target[];
};

export function reachable(status: number | null) {
  return status !== null && status >= 200 && status < 400;
}

export function quorum(regions: Probe[]) {
  const measured = regions.filter((r) => r.available);
  const success = measured.filter((r) => reachable(r.status));
  return success.length >= 2 ? true : measured.length - success.length >= 2 ? false : null;
}
export function decision(r: Reading) {
  if (r.uncertain) return null;
  const vote = r.expectedMatch ?? (r.regions ? quorum(r.regions) : reachable(r.status));
  return vote === true && r.failure ? false : vote;
}
export function advance(before: Snapshot | null, reading: Reading, policy: Partial<Policy> = {}) {
  const events: Notice[] = [];
  const result = decision(reading);
  const consecutiveFailures =
    result === false
      ? (before?.consecutiveFailures ?? (before?.health === 'suspect' ? 1 : 0)) + 1
      : result === null
        ? (before?.consecutiveFailures ?? 0)
        : 0;
  const consecutiveSuccesses =
    result === true ? (before?.consecutiveSuccesses ?? 0) + 1 : result === null ? (before?.consecutiveSuccesses ?? 0) : 0;
  const health: Health =
    result === null
      ? (before?.health ?? 'pending')
      : result
        ? before?.health === 'down' && consecutiveSuccesses < (policy.recoveries ?? 1)
          ? 'down'
          : 'up'
        : before?.health === 'down' || consecutiveFailures >= (policy.failures ?? 2)
          ? 'down'
          : 'suspect';
  if (result !== null && health === 'down' && before?.health !== 'down')
    events.push({
      kind: 'down',
      detail: reading.failure || (reading.status ? 'HTTP ' + reading.status : reading.protocol || 'HTTPS'),
    });
  if (result !== null && health === 'up' && before?.health === 'down')
    events.push({ kind: 'recovered', detail: reading.protocol || 'HTTP ' + reading.status });
  if (reading.dns && before?.dns && reading.dns.join('\n') !== before.dns.join('\n')) {
    const removed = before.dns.filter((x) => !reading.dns?.includes(x));
    const added = reading.dns.filter((x) => !before.dns?.includes(x));
    events.push({ kind: 'dns', detail: [...removed.map((x) => '− ' + x), ...added.map((x) => '+ ' + x)].join('\n').slice(0, 1000) });
  }
  for (const kind of ['tls', 'domain'] as const) {
    const expiry = reading[kind] ?? before?.[kind];
    if (!expiry) continue;
    const remaining = Math.ceil((expiry - reading.at) / day);
    const previous = before?.[kind] === expiry ? Math.ceil((expiry - before.at) / day) : Infinity;
    if ([30, 7, 1, 0].some((n) => previous > n && remaining <= n))
      events.push({ kind, detail: new Date(expiry).toISOString().slice(0, 10) });
  }
  const latest: Snapshot = {
    ...reading,
    consecutiveFailures,
    consecutiveSuccesses,
    health,
    dns: reading.dns ?? before?.dns ?? null,
    tls: reading.tls ?? before?.tls ?? null,
    domain: reading.domain ?? before?.domain ?? null,
  };
  return { latest, events };
}

export type PublicSite = Pick<Target, 'host' | 'minutes' | 'paused' | 'days'> & {
  title?: string;
  color?: string;
  updates?: { at: string; body: string }[];
  mode?: string;
  latest: Pick<Snapshot, 'uncertain' | 'regions' | 'health' | 'at' | 'ms' | 'status'> | null;
  events: { kind: 'down' | 'recovered'; at: number }[];
};
export function displayState(t: PublicSite | Target, now: number) {
  if (t.paused) return 'paused';
  const s = t.latest;
  if (!s) return 'pending';
  if (now - s.at > (t.minutes + 3) * 60000) return 'late';
  if (s.uncertain) return 'unknown';
  if (s.regions && quorum(s.regions) === null) return 'unknown';
  if (s.health === 'up' && s.regions?.some((r) => r.available && !reachable(r.status))) return 'partial';
  return s.health;
}

export const dnsTypes = ['A', 'AAAA', 'MX', 'NS', 'CNAME', 'CAA'] as const;
export type Checks = {
  record?: (typeof dnsTypes)[number];
  mode:
    | 'https'
    | 'http'
    | 'tcp'
    | 'ping'
    | 'heartbeat'
    | 'dns'
    | 'tls'
    | 'dnssec'
    | 'api'
    | 'smtp'
    | 'imap'
    | 'ntp'
    | 'udp'
    | 'websocket'
    | 'minecraft'
    | 'propagation'
    | 'bgp'
    | 'domain'
    | 'browser';
  code?: number;
  header?: string;
  headerValue?: string;
  port: number;
  path: string;
  keyword: string;
  json: string;
  expected: string;
  threshold: number;
};
export type Incident = {
  escalated?: string;
  id: string;
  started: string;
  ended: string | null;
  reason: string;
  ack: string | null;
  assignee: string | null;
  notes: { at: string; author: string; body: string; shared: boolean }[];
};
export type Operations = {
  standbySamples?: { at: string; good: boolean; ms: number | null }[];
  label?: string;
  tags?: string;
  checks?: Checks;
  group_name?: string;
  repeat_days?: number;
  muted_from?: string;
  muted_until?: string;
  hasbeat?: boolean;
  incidents?: Incident[];
  samples?: { at: string; regions: Probe[] | null; ms: number | null }[];
};
export function validChecks(v: Checks) {
  return (
    !!v &&
    [
      'https',
      'http',
      'tcp',
      'ping',
      'heartbeat',
      'tls',
      'dns',
      'dnssec',
      'api',
      'smtp',
      'imap',
      'ntp',
      'udp',
      'websocket',
      'minecraft',
      'propagation',
      'bgp',
      'domain',
      'browser',
    ].includes(v.mode) &&
    (v.code === undefined || v.code === 0 || (Number.isInteger(v.code) && v.code >= 100 && v.code <= 599)) &&
    (v.header === undefined || (typeof v.header === 'string' && /^[a-zA-Z0-9-]{0,80}$/.test(v.header))) &&
    (v.headerValue === undefined ||
      (typeof v.headerValue === 'string' && v.headerValue.length <= 120 && !/[\r\n]/.test(v.headerValue))) &&
    (!v.headerValue || !!v.header) &&
    (v.mode !== 'bgp' || !v.expected || /^(?:AS)?[0-9]{1,10}$/i.test(v.expected)) &&
    (v.mode !== 'dns' || (!!v.record && dnsTypes.includes(v.record))) &&
    [80, 443, 587, 993, 465, 853].includes(v.port) &&
    typeof v.path === 'string' &&
    /^\/(?!\/)[^\\\s#]{0,200}$/.test(v.path) &&
    [v.keyword, v.expected, v.json].every((s) => typeof s === 'string' && s.length <= 120) &&
    /^[\w.-]*$/.test(v.json) &&
    Number.isInteger(v.threshold) &&
    v.threshold >= 0 &&
    v.threshold <= 60000
  );
}
export function dnsMatches(records: string[], expected: string) {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\.$/, '');
  return records.length > 0 && (!expected.trim() || records.some((x) => normalize(x) === normalize(expected)));
}

export function matches(body: string, c: Checks) {
  if (c.keyword && !body.includes(c.keyword)) return false;
  if (!c.json) return true;
  try {
    let value = JSON.parse(body);
    for (const part of c.json.split('.')) {
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return false;
      value = value[part];
    }
    return typeof value !== 'object' && String(value) === c.expected;
  } catch {
    return false;
  }
}
export function summary(t: Pick<Target, 'days'>, now: number, period = 30) {
  const days = Array.from({ length: period }, (_, i) => {
    const date = new Date(now - (period - i - 1) * day).toISOString().slice(0, 10);
    return t.days.find((d) => d.date === date) ?? { date, good: 0, total: 0, ms: null };
  });
  const total = days.reduce((n, d) => n + d.total, 0),
    good = days.reduce((n, d) => n + d.good, 0);
  return { days, total, good, rate: total ? ((100 * good) / total).toFixed(2) + '%' : '—' };
}

export function monthlyReport(t: Pick<Target, 'days' | 'incidents'>, now: number, offset: 0 | 1) {
  const d = new Date(now);
  const since = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - offset, 1);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - offset + 1, 1);
  const until = Math.min(now, next);
  const incidents = t.incidents?.filter((i) => Date.parse(i.started) < until && (!i.ended || Date.parse(i.ended) > since)) || [];
  const downtime = incidents.reduce(
    (sum, i) => sum + Math.min(i.ended ? Date.parse(i.ended) : now, until) - Math.max(since, Date.parse(i.started)),
    0,
  );
  // Include today even at exactly midnight. The previous UTC month ends just before the next month starts.
  const last = Math.min(now, next - 1);
  const monthly = summary(t, last, Math.floor((last - since) / day) + 1);
  return { monthly, downtime, incidents };
}

export const monitorLimit = 25;
export function checkName(t: Pick<Target, 'checks' | 'host'>) {
  const c = t.checks;
  return (
    t.host +
    (c?.mode === 'dns'
      ? ' · ' + c.record
      : c?.mode === 'tcp'
        ? ':' + c.port
        : c?.mode === 'https' || c?.mode === 'http' || c?.mode === 'websocket' || c?.mode === 'api'
          ? c.path === '/'
            ? ''
            : c.path
          : '')
  );
}
export function addressOf(v: unknown) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return s.length <= 254 && /^[-a-z0-9._+]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(s) ? s : '';
}

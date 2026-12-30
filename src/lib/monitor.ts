import { day } from './expiry.ts';

export type Reading = {
  at: number;
  status: number | null;
  ms: number | null;
  dns: string[] | null;
  tls: number | null;
  domain: number | null;
};
export type Health = 'pending' | 'up' | 'suspect' | 'down';
export type EventKind = 'down' | 'recovered' | 'dns' | 'tls' | 'domain';
export type Notice = { kind: EventKind; detail: string };
export type Snapshot = Reading & { health: Health };
export type Target = {
  id: string;
  host: string;
  minutes: number;
  paused: boolean;
  notify: boolean;
  latest: Snapshot | null;
  days: { date: string; total: number; good: number; ms: number | null }[];
  events: (Notice & { at: number; delivery: 'sent' | 'pending' | 'failed' | 'off' })[];
};
export type Dashboard = { email: string | null; targets: Target[] };

export function reachable(status: number | null) {
  return status !== null && status >= 200 && status < 400;
}

export function advance(before: Snapshot | null, reading: Reading) {
  const events: Notice[] = [];
  const health: Health = reachable(reading.status)
    ? 'up'
    : before?.health === 'suspect' || before?.health === 'down'
      ? 'down'
      : 'suspect';
  if (health === 'down' && before?.health !== 'down')
    events.push({ kind: 'down', detail: reading.status ? 'HTTP ' + reading.status : 'HTTPS' });
  if (health === 'up' && before?.health === 'down') events.push({ kind: 'recovered', detail: 'HTTP ' + reading.status });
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
    health,
    dns: reading.dns ?? before?.dns ?? null,
    tls: reading.tls ?? before?.tls ?? null,
    domain: reading.domain ?? before?.domain ?? null,
  };
  return { latest, events };
}

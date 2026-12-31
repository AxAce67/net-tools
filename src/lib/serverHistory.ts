// Public Kener monitors used by net.aki.sh only.
export const monitors = {
  web: 'net-tools',
  jp: 'srv-jp-server',
  us: 'srv-us-server',
  sg: 'srv-sg-server',
  tyo: 'srv-jp-server-2',
  ams: 'srv-nl-server',
} as const;
export type ServerId = keyof typeof monitors;
const day = 86400;
export const endOfDay = (now: number) => (Math.floor(now / 1000 / day) + 1) * day;
const states = ['UP', 'DOWN', 'DEGRADED', 'MAINTENANCE', 'UNKNOWN'] as const;
type State = (typeof states)[number];
type Bar = { ts: number; countOfUp: number; countOfDown: number; countOfDegraded: number; countOfMaintenance: number };
type Monitor = { currentStatus?: string; uptime?: string; uptimeData?: Bar[] };

function parseMonitor(input: Monitor | undefined, end: number) {
  const bars = new Map<number, Bar>();
  if (Array.isArray(input?.uptimeData)) {
    for (const d of input.uptimeData) {
      if (d && [d.countOfUp, d.countOfDown, d.countOfDegraded, d.countOfMaintenance].every((n) => Number.isSafeInteger(n) && n >= 0))
        bars.set(d.ts, d);
    }
  }
  const days = Array.from({ length: 30 }, (_, i) => {
    const ts = end - (30 - i) * day,
      b = bars.get(ts);
    return {
      date: new Date(ts * 1000).toISOString().slice(0, 10),
      up: b?.countOfUp ?? 0,
      down: b?.countOfDown ?? 0,
      degraded: b?.countOfDegraded ?? 0,
      maintenance: b?.countOfMaintenance ?? 0,
    };
  });
  const observed = days.some((d) => d.up + d.down + d.degraded + d.maintenance > 0);
  const uptime = Number(input?.uptime);
  const state: State = states.find((s) => s === input?.currentStatus) ?? 'UNKNOWN';
  return {
    state,
    uptime: observed && String(input?.uptime ?? '').trim() && Number.isFinite(uptime) && uptime >= 0 && uptime <= 100 ? uptime : null,
    days,
  };
}
export function serverHistory(data: Record<string, Monitor>, end: number) {
  return Object.fromEntries(Object.entries(monitors).map(([id, tag]) => [id, parseMonitor(data[tag], end)])) as Record<
    ServerId,
    ReturnType<typeof parseMonitor>
  >;
}
export type ServerReport = { servers: ReturnType<typeof serverHistory>; fetchedAt: string };

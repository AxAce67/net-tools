import type { Observation } from './server/monitor/observe';

type Metrics = { ms: number | null; loss?: number | null; jitter?: number | null };
function numbers(values: (number | null | undefined)[]) {
  return values.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)).sort((a, b) => a - b);
}
function mean(values: (number | null | undefined)[]) {
  const ns = numbers(values);
  return ns.length ? Math.round((100 * ns.reduce((a, b) => a + b, 0)) / ns.length) / 100 : null;
}
export function quality(rows: (Metrics | undefined)[]) {
  const ns = numbers(rows.map((r) => r?.ms)),
    n = ns.length;
  return {
    count: n,
    median: n ? mean([ns[Math.floor((n - 1) / 2)], ns[Math.floor(n / 2)]]) : null,
    p95: ns[Math.ceil(n * 0.95) - 1] ?? null,
    loss: mean(rows.map((r) => r?.loss)),
    jitter: mean(rows.map((r) => r?.jitter)),
  };
}
type Route = NonNullable<Observation['bgp']>[number];
export function summarize(rows: Observation[], days: number) {
  const latest = rows[0];
  if (!latest) return null;
  const ordered = rows.slice().reverse();
  const routes = new Map<string, { at: string; item: Route }>();
  const last = new Map<string, string>();
  const changes: { ip: string; at: string; before: string; after: string }[] = [];
  const calendar = new Map<string, Map<string, number>>();
  const groups = new Map<number, Observation[]>();
  for (const r of ordered) {
    const day = r.at.slice(0, 10);
    const outages = calendar.get(day) ?? new Map<string, number>();
    for (const s of r.services)
      if (s.state !== 'unknown') outages.set(s.host, (outages.get(s.host) ?? 0) + Number(s.state === 'down'));
    calendar.set(day, outages);
    for (const item of r.bgp ?? []) {
      routes.set(item.ip, { at: r.at, item });
      if (!item.route) continue;
      const text = item.route.prefix ? [item.route.prefix, ...item.route.origins.map((n) => 'AS' + n)].join(' ') : '∅';
      const before = last.get(item.ip);
      if (before && before !== text) changes.unshift({ ip: item.ip, at: r.at, before, after: text });
      last.set(item.ip, text);
    }
    const bin = Math.floor(Date.parse(r.at) / (days * 300000));
    if (!groups.has(bin)) groups.set(bin, []);
    groups.get(bin)!.push(r);
  }
  const series = [...groups.values()].map((group) => ({
    at: group[0].at,
    links: latest.links.map((l) => ({
      from: l.from,
      to: l.to,
      ms: mean(group.map((r) => r.links.find((a) => a.from === l.from && a.to === l.to)?.ms)),
    })),
    services: latest.services.map((s) => {
      const states = group.map((r) => r.services.find((v) => v.host === s.host)?.state);
      return { host: s.host, state: states.includes('down') ? 'down' : states.every((v) => v === 'up') ? 'up' : 'unknown' };
    }),
  }));
  const dns = latest.dns
    .map((r) => ({ name: r.name, ...quality(rows.map((x) => x.dns.find((v) => v.name === r.name))) }))
    .sort((a, b) => (a.median ?? Infinity) - (b.median ?? Infinity));
  const families = latest.families.map((f) => ({
    family: f.family,
    rows: f.rows.map((r) => ({
      region: r.region,
      ...quality(rows.map((x) => x.families.find((a) => a.family === f.family)?.rows.find((v) => v.region === r.region))),
    })),
  }));
  const links = latest.links.map((l) => ({
    ...l,
    stats: quality(rows.map((r) => r.links.find((a) => a.from === l.from && a.to === l.to))),
  }));
  const services = latest.services.map((s) => {
    let up = 0,
      down = 0,
      prior = '';
    const transitions: string[] = [];
    for (const r of ordered) {
      const state = r.services.find((v) => v.host === s.host)?.state;
      if (state === 'down') {
        down++;
        if (prior === 'up') transitions.push(r.at);
      } else if (state === 'up') up++;
      prior = state ?? '';
    }
    return { ...s, up, down, transitions };
  });
  return {
    latest: { ...latest, links, services },
    series,
    count: rows.length,
    start: ordered[0].at,
    dns,
    families,
    routes: [...routes.values()],
    changes,
    calendar: [...calendar].map(([day, map]) => ({ day, sites: [...map].map(([host, down]) => ({ host, down })) })),
  };
}
export type Summary = NonNullable<ReturnType<typeof summarize>>;

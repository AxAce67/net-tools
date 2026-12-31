import type { Observation } from './server/monitor/observe';
export const csvHeader = 'at,metric,source,destination,ms,loss_pct,jitter_ms,state,success,failed,prefix,origin_asns\r\n';
export function csvRows(r: Observation) {
  const rows: (string | number | null | undefined)[][] = [];
  for (const l of r.links) rows.push([r.at, 'ping', l.from, l.to, l.ms, l.loss, l.jitter]);
  for (const f of r.families)
    for (const l of f.rows) rows.push([r.at, 'ipv' + f.family, l.region, 'one.one.one.one', l.ms, l.loss, l.jitter]);
  for (const d of r.dns) rows.push([r.at, 'doh', 'jp', d.name, d.ms]);
  for (const c of r.clocks) rows.push([r.at, 'clock_offset', 'jp', c.server, c.sample?.offset]);
  for (const s of r.services) rows.push([r.at, 'https', 'quorum', s.host, null, null, null, s.state, s.success, s.failed]);
  for (const b of r.bgp ?? [])
    rows.push([
      r.at,
      'bgp',
      'RIPEstat',
      b.ip,
      null,
      null,
      null,
      !b.route ? 'unknown' : b.route.prefix ? 'announced' : 'unannounced',
      null,
      null,
      b.route?.prefix,
      b.route?.origins.join(' '),
    ]);
  for (const n of r.nodes ?? []) for (const l of n.links) rows.push([n.at, 'https_ttfb', n.region, l.to, l.ms]);
  return rows.map((row) => Array.from({ length: 12 }, (_, i) => row[i] ?? '').join(',') + '\r\n').join('');
}

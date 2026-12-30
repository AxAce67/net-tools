// Nearest rank, keeping missing samples out of latency distributions.
export function percentile(values: number[], p: number) {
  if (!values.length || p <= 0 || p > 1) return null;
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
}

export function routePaths(routes: { target_prefix: string; path: number[] }[], prefix: string) {
  const paths = new Map<string, { path: number[]; count: number }>();
  for (const r of routes) {
    if (r.target_prefix !== prefix || !Array.isArray(r.path) || !r.path.length || !r.path.every(Number.isInteger)) continue;
    const key = r.path.join(',');
    const row = paths.get(key) ?? { path: r.path, count: 0 };
    row.count++;
    paths.set(key, row);
  }
  return [...paths.values()].sort((a, b) => b.count - a.count || a.path.join().localeCompare(b.path.join())).slice(0, 5);
}

export function clockSample(t1: number, t2: number, t3: number, t4: number) {
  if (![t1, t2, t3, t4].every(Number.isFinite) || t3 < t2 || t4 < t1 || t3 - t2 > t4 - t1 + 1) return null;
  return { offset: Math.round((t2 - t1 + (t3 - t4)) / 2), delay: Math.max(0, Math.round(t4 - t1 - (t3 - t2))) };
}

// Positive offsets mean the remote clock is ahead. Use one full exchange
// per peer. A disjoint pair of half-RTT ranges cannot support one estimate.
export function compareClocks(data: Partial<Record<'sg' | 'us', unknown>>) {
  const peers = (['sg', 'us'] as const).map((region) => {
    const server = `ntp-${region}.aki.sh`;
    const raw = data[region];
    if (!raw || typeof raw !== 'object') return { server, sample: null };
    const { sent, received, transmitted, end, stratum } = raw as Record<string, number>;
    const timing = clockSample(sent, received, transmitted, end);
    const valid = timing && timing.delay <= 3000 && Number.isInteger(stratum) && stratum >= 1 && stratum <= 15;
    return { server, sample: valid ? { ...timing, stratum, measuredAt: end } : null };
  });
  const usable = peers.flatMap(({ server, sample }) => sample ? [{ server, sample }] : []).sort((a, b) => a.sample.delay - b.sample.delay);
  const [a, b] = usable;
  const conflict = !!b && Math.abs(a.sample.offset - b.sample.offset) > (a.sample.delay + b.sample.delay) / 2 + 2;
  const chosen = conflict ? null : a;
  return { peers, conflict, server: chosen?.server ?? null, sample: chosen?.sample ?? null };
}

// Keep all four timestamps from one exchange. A long initial HTTP connection
// or a queued response can otherwise dominate the estimated offset.
export function bestClockReading<T extends { start: number; end: number; data: { start: number; end: number } }>(readings: T[]) {
  let best: T | undefined;
  let delay = Infinity;
  for (const reading of readings) {
    const sample = clockSample(reading.start, reading.data.start, reading.data.end, reading.end);
    if (sample && sample.delay < delay) {
      best = reading;
      delay = sample.delay;
    }
  }
  return best;
}

// Infer a change only when ICE exposes the same local UDP socket. Browsers
// often redact the related address or merge duplicate candidates.
export function mappingChanged(candidates: string[]) {
  const mappings = new Map<string, string>();
  for (const line of candidates) {
    const parts = line.trim().split(/\s+/);
    const field = (tag: string) => (parts.includes(tag) ? parts[parts.indexOf(tag) + 1] : undefined);
    const base = field('raddr'),
      port = field('rport');
    if (parts[2]?.toLowerCase() !== 'udp' || field('typ') !== 'srflx' || !base || base === '0.0.0.0' || base === '::' || !Number(port)) continue;
    const key = JSON.stringify([parts[1], base, port]);
    const external = JSON.stringify([parts[4], parts[5]]);
    if (mappings.has(key) && mappings.get(key) !== external) return true;
    mappings.set(key, external);
  }
  return false;
}

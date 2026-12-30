import { percentile } from '../../lib/measurement.ts';

export type Point = { at: number; value: number | null };

export function summarize(points: Point[]) {
  const values: number[] = [];
  const changes: Point[] = [];
  for (const [i, { at, value }] of points.entries()) {
    if (value !== null) values.push(value);
    const previous = points[i - 1]?.value;
    changes.push({ at, value: previous == null || value === null ? null : Math.abs(value - previous) });
  }
  const deltas = changes.flatMap((p) => (p.value === null ? [] : [p.value]));
  return {
    median: percentile(values, 0.5),
    p95: percentile(values, 0.95),
    failed: points.length - values.length,
    changes,
    jitter: deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null,
  };
}

export function deviceOffset(local: { offset: number; delay: number } | null, peer: { offset: number; delay: number } | null) {
  if (!local || !peer) return null;
  return { value: -(local.offset + peer.offset) || 0, uncertainty: Math.ceil((local.delay + peer.delay) / 2) + 2 };
}

// Clock adjustments can put wall timestamps out of order. Keep the graph
// and its cursor on the same axis, falling back to sample order together.
export function samplePositions(points: Point[]) {
  const ordered = points.every((p, i) => !i || p.at > points[i - 1].at);
  const start = points[0]?.at ?? 0;
  const duration = (points.at(-1)?.at ?? 0) - start;
  return points.map(({ at }, i) => (points.length === 1 ? 0.5 : ordered ? (at - start) / duration : i / (points.length - 1)));
}
export function closestSample(positions: number[], target: number) {
  return positions.reduce((best, pos, i) => (Math.abs(pos - target) < Math.abs(positions[best] - target) ? i : best), 0);
}

// A failed HTTPS request is not proof that the entire device went offline.
export function interruptions(points: Point[]) {
  const events: { start: number; failures: number; recovered: number | null }[] = [];
  for (const p of points) {
    const last = events.at(-1);
    if (p.value === null) {
      if (last?.recovered === null) last.failures++;
      else events.push({ start: p.at, failures: 1, recovered: null });
    } else if (last?.recovered === null) last.recovered = p.at;
  }
  return events;
}

export function samplesCsv(points: Point[], loss: Point[]) {
  const rows = [...points.map((p) => ({ ...p, metric: 'https_ms' })), ...loss.map((p) => ({ ...p, metric: 'webrtc_loss_pct' }))];
  return [
    'utc,metric,value,status',
    ...rows
      .sort((a, b) => a.at - b.at)
      .map((p) => [new Date(p.at).toISOString(), p.metric, p.value ?? '', p.value === null ? 'missing' : 'ok'].join(',')),
  ].join('\r\n');
}

export function loadedLatency(idle: number[], download: number[], upload: number[]) {
  const summarizePhase = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const n = sorted.length;
    return {
      count: n,
      median: n ? (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2 : null,
      p95: percentile(sorted, 0.95),
    };
  };
  const base = summarizePhase(idle);
  return [base, summarizePhase(download), summarizePhase(upload)].map((phase, i) => {
    const sufficient = base.count >= 3 && phase.count >= 3 && i > 0;
    return {
      ...phase,
      added: sufficient ? Math.max(0, phase.median! - base.median!) : null,
      tail: sufficient ? Math.max(0, phase.p95! - base.p95!) : null,
    };
  });
}

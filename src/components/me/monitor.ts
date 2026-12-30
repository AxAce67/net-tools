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

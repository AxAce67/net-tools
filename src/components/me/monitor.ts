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

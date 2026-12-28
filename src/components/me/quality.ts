// Turns speed-test numbers into "how well will this work for …", in the
// spirit of Cloudflare's AIM scores. The limits are rough rules of thumb.

type Measures = {
  down: number | null; // Mbit/s
  up: number | null;
  latency: number | null; // idle round trip, ms
  jitter: number | null; // ms
  bloat: number | null; // extra round trip under load, ms
  loss: number | null; // percent; null when not measured
};
type Grade = 'great' | 'good' | 'fair' | 'poor';
type Reason = 'down' | 'up' | 'latency' | 'jitter' | 'bloat' | 'loss';
export type Rating = { grade: Grade; reason: Reason | null };

type Limit = { [K in Reason]?: number };
const GRADES: Grade[] = ['great', 'good', 'fair'];

/** Higher-is-better measures (speeds) must be at least the limit; the rest at most. */
function rate(m: Measures, levels: Limit[]): Rating {
  let firstMiss: Reason | null = null;
  for (let level = 0; level < levels.length; level++) {
    const limit = levels[level];
    const miss = (Object.keys(limit) as Reason[]).find((key) => {
      const value = m[key];
      if (value === null) return false; // not measured: no verdict either way
      return key === 'down' || key === 'up' ? value < limit[key]! : value > limit[key]!;
    });
    if (!miss) return { grade: GRADES[level], reason: level === 0 ? null : firstMiss };
    firstMiss ??= miss;
  }
  return { grade: 'poor', reason: firstMiss };
}

export function rateUses(m: Measures): Record<'streaming' | 'gaming' | 'calls', Rating> {
  return {
    // 4K video needs about 25 Mbit/s; buffering hides delay but not heavy loss.
    streaming: rate(m, [{ down: 25, loss: 2 }, { down: 10, loss: 3 }, { down: 5, loss: 5 }]),
    // Games care about delay and its swings far more than speed.
    gaming: rate(m, [
      { latency: 30, jitter: 5, bloat: 30, loss: 0.5, down: 5 },
      { latency: 60, jitter: 15, bloat: 100, loss: 1, down: 3 },
      { latency: 100, jitter: 30, bloat: 250, loss: 2 },
    ]),
    // Video calls need speed both ways and steady, low delay.
    calls: rate(m, [
      { down: 3, up: 3, latency: 100, jitter: 20, bloat: 100, loss: 1 },
      { down: 1.5, up: 1.5, latency: 150, jitter: 40, bloat: 200, loss: 3 },
      { down: 0.5, up: 0.5, latency: 300, loss: 5 },
    ]),
  };
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateUses } from './quality.ts';

test('a fast, steady line is great for everything', () => {
  const r = rateUses({ down: 200, up: 100, latency: 10, jitter: 1, bloat: 5, loss: 0 });
  assert.deepEqual([r.streaming.grade, r.gaming.grade, r.calls.grade], ['great', 'great', 'great']);
});

test('bufferbloat hurts games and calls but not video', () => {
  const r = rateUses({ down: 40, up: 100, latency: 20, jitter: 4, bloat: 237, loss: null });
  assert.equal(r.streaming.grade, 'great');
  assert.deepEqual(r.gaming, { grade: 'fair', reason: 'bloat' });
  assert.deepEqual(r.calls, { grade: 'fair', reason: 'bloat' });
});

test('unmeasured loss does not count against the line', () => {
  assert.equal(rateUses({ down: 50, up: 50, latency: 10, jitter: 1, bloat: 10, loss: null }).gaming.grade, 'great');
});

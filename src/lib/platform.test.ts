import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overall, webHistory, type Check } from './platform.ts';
test('status needs all checks and failures take priority', () => {
  assert.equal(overall([]), 'unknown');
  assert.equal(overall(['up', 'unknown']), 'unknown');
  assert.equal(overall(['unknown', 'down']), 'down');
  assert.equal(overall(['up', 'up']), 'up');
});
const now = Date.parse('2026-12-31T00:10Z');
const sample = (minutes: number, state: Check = 'up') => ({
  at: new Date(now - minutes * 60000).toISOString(),
  state,
  success: state === 'up' ? 3 : 0,
  failed: state === 'down' ? 3 : 0,
});
test('website readings expire without implying downtime', () => {
  assert.equal(webHistory([], now).stale, true);
  assert.equal(webHistory([sample(11)], now).stale, true);
  assert.equal(webHistory([sample(10)], now).stale, false);
});
test('daily counts use UTC and missing readings separate failed periods', () => {
  const h = webHistory(
    [sample(35, 'down'), sample(30, 'down'), sample(15, 'down'), sample(10, 'unknown'), sample(5, 'down'), sample(0)],
    now,
  );
  assert.equal(h.days.length, 30);
  assert.equal(h.days[28].down, 3);
  assert.deepEqual(h.days[29], { date: '2026-12-31', up: 1, unknown: 1, down: 1 });
  assert.deepEqual(
    h.incidents.map((i) => i.count),
    [1, 1, 2],
  );
  assert.ok(h.incidents.every((i) => i.recovery === sample(0).at));
});

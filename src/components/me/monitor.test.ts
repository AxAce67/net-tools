import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, deviceOffset, closestSample, samplePositions } from './monitor.ts';

test('a missing HTTPS sample breaks the jitter sequence, not a zero RTT', () => {
  const stats = summarize([10, 14, null, 100, 102].map((value, at) => ({ value, at })));
  assert.equal(stats.failed, 1);
  assert.equal(stats.median, 14);
  assert.equal(stats.p95, 102);
  assert.equal(stats.jitter, 3);
  assert.deepEqual(
    stats.changes.map((p) => p.value),
    [null, 4, null, null, 2],
  );
});
test('insufficient samples do not claim a perfect connection', () => {
  const s = summarize([{ at: 0, value: null }]);
  assert.equal(s.jitter, null);
  assert.equal(s.median, null);
  assert.equal(s.p95, null);
  assert.equal(summarize([{ at: 0, value: 1 }]).jitter, null);
});
test('device offset reverses the remote clock sign and accounts for both links', () => {
  const local = { offset: 100, delay: 11 },
    peer = { offset: -10, delay: 50 };
  assert.deepEqual(deviceOffset(local, peer), { value: -90, uncertainty: 33 });
  assert.equal(deviceOffset({ ...local, offset: -20 }, peer)?.value, 30);
  assert.equal(deviceOffset(local, null), null);
  assert.equal(deviceOffset(null, peer), null);
});

test('cursor follows real sample spacing, even across gaps or a clock change', () => {
  const positions = (times: number[]) => samplePositions(times.map((at) => ({ at, value: null })));
  assert.deepEqual(positions([100]), [0.5]);
  assert.deepEqual(positions([10, 20, 110]), [0, 0.1, 1]);
  assert.deepEqual(positions([1, 1, 0]), [0, 0.5, 1]);
  assert.equal(closestSample([0, 0.1, 1], 0.3), 1);
  assert.equal(closestSample([0, 0.1, 1], 1.2), 2);
});

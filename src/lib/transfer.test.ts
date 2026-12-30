import assert from 'node:assert/strict';
import test from 'node:test';
import { transferSeconds } from './transfer.ts';
test('transfer time respects decimal and binary bytes, bits and invalid input', () => {
  assert.equal(transferSeconds(1, 'GB', 100, 'Mbps'), 80);
  assert.equal(transferSeconds(1, 'GiB', 1, 'MiB/s'), 1024);
  assert.equal(transferSeconds(NaN, 'GB', 1, 'Gbps'), null);
  assert.equal(transferSeconds(1, 'MB', 0, 'Mbps'), null);
  assert.equal(transferSeconds(1, 'TB', 1, 'Gbps'), 8000);
});

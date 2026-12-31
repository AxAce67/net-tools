import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quality, summarize } from './observationStats.ts';
import { csvRows } from './observationCsv.ts';
import { epoch, schedule } from './schedules.ts';
import { localReport } from './labs.ts';
import type { Observation } from './server/monitor/observe';

test('cron skips current minute, handles numeric weekdays, leap years and day OR', () => {
  const start = Date.UTC(2024, 0, 1);
  assert.match(schedule('*/15 0 * * 1-5', true, start)[2], /2024-01-01 00:15/);
  assert.match(schedule('0 0 2 * 7', false, start)[3], /2024-01-07/);
  assert.match(schedule('0 0 29 2 *', true, start)[6], /2040-02-29/);
  for (const input of ['*/0 * * * *', '0 0 31 4 *', '0 24 * * *', '0 0 * * 8']) assert.throws(() => schedule(input, true));
});
test('Unix conversion is timezone independent', () => {
  assert.equal(epoch('1970-01-01T09:00:00+09:00')[2], 'Unix · 0 s');
  assert.equal(epoch('1000ms')[0], epoch('1s')[0]);
  assert.throws(() => epoch('2025-02-29T12:00Z'));
});
test('numeric IP, bounded prefix split, TCP window limit', () => {
  assert.equal(localReport('ipformat', 'IPv6 0b1', false)[0], 'IPv6 · ::1');
  assert.equal(localReport('ipformat', '0xffffffff', false)[0], 'IPv4 · 255.255.255.255');
  assert.throws(() => localReport('ipformat', 'IPv4 4294967296', true));
  assert.equal(localReport('v6split', '2001:db8::/63 /64', true)[2], '2001:db8:0:1::/64');
  assert.equal(localReport('v6split', '::/0 /128', true).length, 259);
  assert.match(localReport('bdp', '100 100 125', false).at(-1)!, /10.24 Mbps/);
});
test('quality excludes missing signals, preserves zeroes', () => {
  assert.deepEqual(quality([undefined, { ms: null, loss: 100 }, { ms: 0, loss: 0 }, { ms: 21, jitter: 0 }]), {
    count: 2,
    median: 10.5,
    p95: 21,
    loss: 50,
    jitter: 0,
  });
});
test('outages survive binning and missing BGP samples never imply withdrawal', () => {
  const sample = (n: number, state: string, asn: number | null): Observation => ({
    at: new Date(Date.UTC(2026, 1, 1, 0, n)).toISOString(),
    links: [],
    clocks: [],
    nodes: [],
    dns: [],
    families: [],
    services: [{ host: 'example.org', state, success: 0, failed: 0 }],
    bgp: [{ ip: '192.0.2.1', route: asn ? { prefix: '192.0.2.0/24', origins: [asn] } : null }],
  });
  const data = [sample(10, 'unknown', 2), sample(5, 'down', null), sample(0, 'up', 1)];
  const result = summarize(data, 30)!;
  assert.equal(result.series[0].services[0].state, 'down');
  assert.equal(result.latest.services[0].up, 1);
  assert.equal(result.latest.services[0].transitions.length, 1);
  assert.equal(result.calendar[0].sites[0].down, 1);
  assert.equal(result.changes.length, 1);
  assert.equal(csvRows(data[0]).trim().split('\r\n')[0].split(',').length, 12);
  assert.equal(summarize([], 1), null);
});

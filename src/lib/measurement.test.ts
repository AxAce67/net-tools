import assert from 'node:assert/strict';
import test from 'node:test';
import { compareClocks, bestClockReading, clockSample, mappingChanged, percentile, routePaths } from './measurement.ts';
import { mtuReply, webReply } from './server/agentClient.ts';

test('P95 uses observed samples, not zeros for lost replies', () => {
  const values = Array.from({ length: 20 }, (_, i) => 20 - i);
  assert.equal(percentile(values, 0.95), 19);
  assert.equal(values[0], 20);
  assert.equal(percentile([], 0.95), null);
  assert.equal(percentile([9, 5, 7], 0.5), 7);
});
test('time sample removes processing and rejects impossible times', () => {
  assert.deepEqual(clockSample(100, 125, 145, 150), { offset: 10, delay: 30 });
  assert.equal(clockSample(100, 130, 110, 150), null);
  assert.equal(clockSample(100, 130, 190, 120), null);
});
test('AS paths preserve prepending and exclude more specific routes', () => {
  const r = { target_prefix: '1.1.1.0/24', path: [2, 1, 1] };
  assert.deepEqual(routePaths([r, r, { ...r, target_prefix: '1.1.1.0/25' }], r.target_prefix), [{ path: r.path, count: 2 }]);
});
test('regional MTU accepts silence and rejects invented sizes', () => {
  const address = '1.1.1.1';
  assert.deepEqual(mtuReply({ address, replies: [] }), { address, replies: [] });
  assert.equal(mtuReply({ address, replies: [9000] }), null);
  assert.equal(mtuReply({ address, replies: [1500, 1500] }), null);
});
test('regional web requires a valid timestamp, IP and HTTP status', () => {
  const item = { address: '1.1.1.1', tls: 'TLSv1.3', expires: '2027-01-02', ms: 10, status: 200 };
  assert.deepEqual(webReply(item), item);
  assert.equal(webReply({ ...item, status: 0 }), null);
  assert.equal(webReply({ ...item, expires: 'bad' }), null);
});

test('ICE mapping differences need the same known local endpoint', () => {
  const line = 'candidate:1 1 udp 1 1.1.1.1 13001 typ srflx raddr 192.168.1.1 rport 11001';
  const other = line.replace('13001', '13002');
  assert.equal(mappingChanged([line, other]), true);
  assert.equal(mappingChanged([line, other.replace('11001', '11002')]), false);
  assert.equal(mappingChanged([line, other].map((v) => v.replace('192.168.1.1', '0.0.0.0'))), false);
});

test('clock readings discard queue delays and ignore impossible samples', () => {
  const slow = { start: 0, data: { start: 40, end: 41 }, end: 580 };
  const quick = { start: 600, data: { start: 620, end: 690 }, end: 710 };
  const invalid = { start: 800, data: { start: 850, end: 900 }, end: 801 };
  assert.equal(bestClockReading([slow, quick, invalid]), quick);
  assert.equal(bestClockReading([invalid]), undefined);
});

test('only remote NTP peers can correct the web host clock', () => {
  const sg = { sent: 1000, received: 1043, transmitted: 1044, end: 1081, stratum: 2 };
  const us = { ...sg, received: 1058, transmitted: 1059, end: 1121 };
  const paired = compareClocks({ us, sg });
  assert.equal(paired.server, 'ntp-sg.aki.sh');
  assert.equal(paired.sample?.offset, 3);
  assert.equal(paired.sample?.delay, 80);
  assert.equal(compareClocks({ us, sg: { ...sg, stratum: 16 } }).server, 'ntp-us.aki.sh');
  assert.equal(compareClocks({ sg: null, us: { ...us, end: NaN } }).sample, null);
  const conflict = compareClocks({ sg, us: { ...us, received: 1500, transmitted: 1501 } });
  assert.ok(conflict.conflict);
  assert.equal(conflict.sample, null);
  assert.equal(conflict.peers.length, 2);
});

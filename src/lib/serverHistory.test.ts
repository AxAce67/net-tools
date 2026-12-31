import test from 'node:test';
import assert from 'node:assert/strict';
import { serverHistory, endOfDay } from './serverHistory.ts';
const end = endOfDay(Date.parse('2026-12-31T23:59:59Z'));
const bar = { ts: end - 86400, countOfUp: 12, countOfDown: 1, countOfDegraded: 2, countOfMaintenance: 3 };
test('Kener histories allow only net-tools hosts and align UTC days', () => {
  const report = serverHistory(
    {
      'srv-us-server': { currentStatus: 'DEGRADED', uptime: '99.9906', uptimeData: [bar, { ...bar, ts: end }] },
      other: { currentStatus: 'DOWN' },
    },
    end,
  );
  assert.deepEqual(Object.keys(report), ['web', 'jp', 'us', 'sg', 'tyo', 'ams']);
  assert.equal(report.us.state, 'DEGRADED');
  assert.equal(report.us.uptime, 99.9906);
  assert.equal(report.us.days.length, 30);
  assert.deepEqual(report.us.days[29], { date: '2026-12-31', up: 12, down: 1, degraded: 2, maintenance: 3 });
  assert.equal(report.us.days[0].date, '2026-12-02');
  assert.equal(report.jp.state, 'UNKNOWN');
  assert.equal(report.jp.uptime, null);
});
test('keeps maintenance distinct and missing samples out of uptime', () => {
  const r = serverHistory(
    {
      'net-tools': { currentStatus: 'NO_DATA', uptime: '100', uptimeData: [{ ...bar, countOfUp: -1 }] },
      'srv-jp-server-2': { currentStatus: 'MAINTENANCE' },
      'srv-nl-server': { currentStatus: 'DOWN', uptime: '0', uptimeData: [{ ...bar, countOfUp: 0 }] },
    },
    end,
  );
  assert.equal(r.web.state, 'UNKNOWN');
  assert.equal(r.web.uptime, null);
  assert.equal(r.tyo.state, 'MAINTENANCE');
  assert.equal(r.ams.uptime, 0);
  assert.equal(r.ams.state, 'DOWN');
});

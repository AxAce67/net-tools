import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, decision, matches, summary, validChecks, type Checks, type Target } from './monitor.ts';
const c: Checks = {
  mode: 'https',
  port: 443,
  keyword: 'ok',
  json: 'result.0.status',
  expected: 'ok',
  threshold: 1200,
  path: '/healthz',
};
test('content checks require keyword and own JSON properties', () => {
  assert(matches('{"result":[{"status":"ok"}]}', c));
  for (const value of ['ok', '{}', '{"result":[{"status":"not ok"}]}']) assert(!matches(value, c));
  assert(!matches('{}', { ...c, keyword: '', json: 'constructor' }));
});
test('check rules restrict paths, ports and latency bounds', () => {
  assert(validChecks(c));
  for (const path of ['//example.org', '/\\example.org', 'a', '/a#b', '/a b']) assert(!validChecks({ ...c, path }));
  for (const threshold of [-1, 60001, 1.5]) assert(!validChecks({ ...c, threshold }));
  assert(!validChecks({ ...c, port: 1 }));
});
test('HTTP 200 can fail a condition but missing votes cannot open an incident', () => {
  const sample = { status: 200, ms: 20, tls: null, domain: null, dns: null, at: 1, failure: 'Content / JSON' };
  assert.equal(decision({ ...sample, regions: [] }), null);
  const first = advance(null, sample);
  const second = advance(first.latest, sample);
  assert.equal(second.events[0].detail, sample.failure);
  assert.equal(second.latest.health, 'down');
  assert.equal(advance(second.latest, { ...sample, failure: undefined }).latest.health, 'up');
});
test('dashboard weights completed samples and excludes gaps across month boundary', () => {
  const t = {
    days: [
      { date: '2026-12-31', good: 100, total: 100, ms: 2 },
      { date: '2027-01-01', good: 1, total: 2, ms: 1 },
    ],
  } as Target;
  const s = summary(t, Date.parse('2027-01-01T01:00:00Z'));
  assert.equal(s.rate, '99.02%');
  assert.equal(s.days.length, 30);
  assert.equal(s.days[0].total, 0);
});
import { addressOf, checkName, monitorLimit } from './monitor.ts';
import { dueJobs, type StandbyState } from './standby.ts';
test('monitor identities distinguish path and port', () => {
  assert.equal(checkName({ host: 'example.org', checks: c }), 'example.org/healthz');
  assert.equal(checkName({ host: 'example.org', checks: { ...c, mode: 'tcp' } }), 'example.org:443');
  assert.equal(monitorLimit, 25);
});
test('invites use the same canonical address as login', () => {
  assert.equal(addressOf(' Alice+ops@Example.org '), 'alice+ops@example.org');
  for (const address of ['x@x', 'a@b.c,other@example.org', 'a@b.c\nCc: a@b.c', null]) assert.equal(addressOf(address), '');
});
test('standby honors freshness, due times, and never treats heartbeat ingress as a pull check', () => {
  const job = { id: 'one', minutes: 5, host: 'example.org', checks: c };
  const state: StandbyState = {
    synced: 1000,
    healthy: 1000,
    due: {},
    outbox: [],
    jobs: [job, { ...job, id: 'two', checks: { ...c, mode: 'heartbeat' } }],
  };
  assert.deepEqual(dueJobs(state, 120999), []);
  assert.deepEqual(dueJobs(state, 121000), [job]);
  assert.deepEqual(dueJobs({ ...state, due: { one: 130000 } }, 121000), []);
  assert.deepEqual(dueJobs(state, 86401001), []);
});

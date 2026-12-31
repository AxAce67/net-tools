import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, reachable, monthlyReport } from './monitor.ts';
import { day } from './expiry.ts';
const reading = { at: 100 * day, status: 200, ms: 123, dns: ['A 192.0.2.1'], tls: 131 * day, domain: null };
test('two failed samples open one incident, successful check closes it once', () => {
  const fail = { ...reading, status: null, dns: null };
  const a = advance(null, fail);
  assert.equal(a.latest.health, 'suspect');
  assert.deepEqual(a.events, []);
  assert.deepEqual(advance(a.latest, reading).events, []);
  const b = advance(a.latest, { ...fail, status: 503 });
  assert.deepEqual(b.events, [{ kind: 'down', detail: 'HTTP 503' }]);
  assert.deepEqual(advance(b.latest, fail).events, []);
  const c = advance(b.latest, reading);
  assert.equal(c.events[0].kind, 'recovered');
  assert.deepEqual(advance(c.latest, reading).events, []);
  assert.deepEqual([null, 199, 200, 301, 399, 400, 500].map(reachable), [false, false, true, true, true, false, false]);
});
test('missing data keeps baselines, threshold crossing and DNS changes emit once', () => {
  const a = advance(null, reading);
  const b = advance(a.latest, { ...reading, at: 101 * day, dns: null, tls: null });
  assert.deepEqual(b.events, [{ kind: 'tls', detail: '1970-05-12' }]);
  assert.deepEqual(b.latest.dns, reading.dns);
  const c = advance(b.latest, { ...reading, at: 102 * day, dns: [] });
  assert.deepEqual(c.events, [{ kind: 'dns', detail: '− A 192.0.2.1' }]);
});
test('expiry notices fire once per threshold and reset on renewal', () => {
  let prior = advance(null, reading).latest;
  for (const remaining of [30, 29, 8, 7, 6, 2, 1, 0, -1]) {
    const result = advance(prior, { ...reading, at: (131 - remaining) * day });
    assert.equal(result.events.length, [30, 7, 1, 0].includes(remaining) ? 1 : 0);
    prior = result.latest;
  }
  const renewed = advance(prior, { ...reading, tls: 220 * day, at: 133 * day });
  assert.equal(renewed.events.length, 0);
  assert.equal(advance(renewed.latest, { ...reading, tls: 220 * day, at: 190 * day }).events.length, 1);
});
import { quorum, displayState, type Probe, type PublicSite } from './monitor.ts';
test('two regions decide and a missing probe never votes down', () => {
  const up: Probe = { region: 'jp', status: 200, ms: 5, available: true };
  const down: Probe = { ...up, region: 'us', status: 503 };
  const gap: Probe = { region: 'sg', status: null, ms: null, available: false };
  assert.equal(quorum([up, down, gap]), null);
  assert.equal(quorum([up, down, { ...gap, available: true }]), false);
  const partial: Probe[] = [up, down, { ...up, region: 'sg' }];
  assert.equal(quorum(partial), true);
  const site: PublicSite = {
    host: 'example.org',
    minutes: 5,
    days: [],
    events: [],
    paused: false,
    latest: advance(null, { ...reading, regions: partial }).latest,
  };
  assert.equal(displayState(site, reading.at), 'partial');
  assert.equal(displayState(site, reading.at + day), 'late');
  const suspect = advance(null, { ...reading, regions: [up, down, { ...gap, available: true }] });
  const missing = advance(suspect.latest, { ...reading, regions: [up, down, gap] });
  assert.deepEqual(missing.events, []);
  assert.equal(missing.latest.health, 'suspect');
});

test('monthly reports align UTC dates, measured uptime and incidents across a leap month boundary', () => {
  const target = {
    days: ['2024-02-29', '2024-03-01'].map((date, i) => ({ date, total: 2, good: i + 1, ms: null })),
    incidents: [{ id: '1', started: '2024-02-29T23:59:00Z', ended: null, reason: 'Timeout', ack: null, assignee: null, notes: [] }],
  };
  const now = Date.parse('2024-03-01T00:00:00Z');
  const prev = monthlyReport(target, now, 1);
  assert.equal(prev.monthly.days.length, 29);
  assert.equal(prev.monthly.days[0].date, '2024-02-01');
  assert.equal(prev.monthly.rate, '50.00%');
  assert.equal(prev.downtime, 60000);
  const current = monthlyReport(target, now, 0);
  assert.deepEqual(current.monthly.days, [target.days[1]]);
  assert.equal(current.monthly.rate, '100.00%');
  assert.equal(current.downtime, 0);
  assert.equal(monthlyReport(target, now + 1000, 0).downtime, 1000);
});

import { validChecks, dnsMatches, checkName, type Checks } from './monitor.ts';
test('DNS checks require known types and optionally compare full answers', () => {
  const c: Checks = {
    mode: 'dns',
    record: 'MX',
    port: 443,
    keyword: '',
    json: '',
    expected: '10 mx.example.org',
    path: '/',
    threshold: 0,
  };
  assert.equal(validChecks(c), true);
  assert.equal(validChecks({ ...c, record: undefined }), false);
  assert.equal(checkName({ host: 'example.org', checks: c }), 'example.org · MX');
  assert.equal(dnsMatches(['10 MX.example.org.'], c.expected), true);
  assert.equal(dnsMatches(['110 mx.example.org.'], c.expected), false);
  assert.equal(dnsMatches([], ''), false);
  for (const mode of ['dnssec', 'tls'] as const) assert.equal(validChecks({ ...c, mode }), true);
});

test('an explicit API status still requires the body and header checks', () => {
  const r = { ...reading, status: 404, expectedMatch: true };
  assert.equal(advance(null, r).latest.health, 'up');
  assert.equal(advance(null, { ...r, failure: 'Header' }).latest.health, 'suspect');
  assert.equal(advance(null, { ...reading, expectedMatch: false }).latest.health, 'suspect');
});
test('inconclusive measurements do not open or resolve incidents', () => {
  const r = { ...reading, uncertain: true };
  assert.equal(advance(null, r).latest.health, 'pending');
  assert.equal(advance({ ...reading, health: 'down' }, r).latest.health, 'down');
});

test('monitor method allowlist and condition boundaries', () => {
  const base = { port: 443, path: '/', keyword: '', json: '', expected: '', threshold: 0 };
  for (const mode of [
    'api',
    'browser',
    'smtp',
    'imap',
    'ntp',
    'udp',
    'websocket',
    'minecraft',
    'propagation',
    'bgp',
    'domain',
  ] as const)
    assert.equal(validChecks({ ...base, mode }), true);
  for (const invalid of [
    { code: 600 },
    { header: 'bad\nname' },
    { headerValue: 'no header' },
    { path: '//elsewhere.org' },
    { port: 123 },
  ])
    assert.equal(validChecks({ ...base, mode: 'api', ...invalid }), false);
  assert.equal(validChecks({ ...base, mode: 'bgp', expected: 'AS' }), false);
});

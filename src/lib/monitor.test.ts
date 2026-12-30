import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, reachable } from './monitor.ts';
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

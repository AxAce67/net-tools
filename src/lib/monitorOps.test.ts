import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, type Target } from './monitor.ts';
import {
  defaults,
  baseCheck,
  validPolicy,
  objective,
  readConfig,
  downloadConfig,
  validateDefinition,
  definition,
} from './monitorOps.ts';

const ok = { status: 200, ms: 30, at: 1000, tls: null, domain: null, dns: null };
const bad = { ...ok, status: 503 };
test('custom failure and recovery windows open and close a single incident', () => {
  const p = { failures: 3, recoveries: 2 };
  const a = advance(null, bad, p);
  const b = advance(a.latest, bad, p);
  assert.equal(b.latest.health, 'suspect');
  const c = advance(b.latest, bad, p);
  assert.equal(c.events[0].kind, 'down');
  assert.equal(advance(c.latest, bad, p).events.length, 0);
  const d = advance(c.latest, ok, p);
  assert.equal(d.latest.health, 'down');
  const e = advance(d.latest, { ...ok, uncertain: true }, p);
  assert.equal(e.events.length, 0);
  const f = advance(e.latest, ok, p);
  assert.equal(f.events[0].kind, 'recovered');
  assert.equal(advance(f.latest, bad, { failures: 1 }).latest.health, 'down');
});
test('reject invalid schedule, goal, priority and failure windows', () => {
  assert.equal(validPolicy({ ...defaults, start: 21, end: 7 }), true);
  for (const change of [
    { timeout: 31 },
    { priority: 4 },
    { goal: 0 },
    { start: -1 },
    { end: 24 },
    { failures: 0 },
    { recoveries: 2.5 },
    { events: 'typo' },
  ])
    assert.equal(validPolicy({ ...defaults, ...change } as typeof defaults), false);
});
test('sample-based objectives exclude missing checks and do not round before comparison', () => {
  assert.equal(objective(0, 0, 99.9, 30).met, null);
  assert.equal(objective(999, 1000, 99.9, 30).met, true);
  assert.equal(objective(99899, 100000, 99.9, 30).met, false);
  assert.ok(Math.abs(objective(10, 10, 99.9, 30).allowed - 43.2) < 0.001);
});
test('portable definitions round trip commas and quotes and omit operational state', () => {
  const t = {
    host: 'example.org',
    minutes: 5,
    label: '=test,"日本語"',
    tags: 'web',
    checks: { ...baseCheck, keyword: 'a,b' },
    publication: 'hidden-id',
    latest: {},
  } as Target;
  for (const csv of [true, false]) {
    const text = downloadConfig([t], csv);
    assert.ok(!text.includes('hidden-id'));
    const rows = readConfig(text);
    assert.deepEqual(rows, [definition(t)]);
    assert.ok(validateDefinition(rows[0]));
    assert.equal(validateDefinition({ ...rows[0], host: 'localhost' }), false);
  }
  assert.throws(() => readConfig('bad,header'));
});

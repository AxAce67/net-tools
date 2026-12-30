import { test } from 'node:test';
import assert from 'node:assert/strict';
import { domainName, day, expiryStatus, calendar, readDates } from './expiry.ts';

const item = { host: 'example.org', issuer: 'Test', checked: Date.UTC(2026, 0, 1), expires: Date.UTC(2026, 1, 1), problem: false };
test('expiry accepts normalized domain names alone', () => {
  assert.equal(domainName('EXAMPLE.ORG.'), 'example.org');
  assert.equal(domainName('例え.テスト'), 'xn--r8jz45g.xn--zckzah');
  for (const s of [
    '192.0.2.1',
    '*.example.org',
    'name@example.org',
    'https://example.org',
    'example.org:443',
    'example.org/path',
    'example.org\nATTENDEE:abc',
  ])
    assert.equal(domainName(s), null);
});
test('stored expiration dates are validated, distinct, sorted and capped', () => {
  assert.deepEqual(readDates('not json'), []);
  const dates = readDates(
    JSON.stringify([
      null,
      {},
      item,
      item,
      { ...item, host: 'example.net', expires: 123 },
      { ...item, host: 'bad/path' },
      { ...item, host: 'example.com', expires: null },
    ]),
  );
  assert.deepEqual(
    dates.map((x) => x.host),
    ['example.net', 'example.org'],
  );
  assert.equal(readDates(JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ ...item, host: i + '.example.org' })))).length, 20);
});
test('expiry thresholds and calendar timestamps use UTC instants', () => {
  assert.deepEqual(
    [0, day, 7 * day, 7 * day + 1, 30 * day, 31 * day].map((n) => expiryStatus(n, 0)),
    ['expired', 'urgent', 'urgent', 'soon', 'soon', 'later'],
  );
  const text = calendar(item);
  assert.match(text, /DTSTART:20260201T000000Z\r\n/);
  assert.match(text, /TRIGGER:-P7D/);
  assert.ok(
    calendar({ ...item, host: 'a'.repeat(60) + '.example.org' })
      .split('\r\n')
      .every((l) => l.length <= 75),
  );
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dnsState, routeInput, zoneNames } from './trust.ts';

test('RPKI distinguishes observed origins and exact intended prefixes', () => {
  assert.deepEqual(routeInput('1.1.1.1', ''), { mode: 'ip', ip: '1.1.1.1' });
  assert.deepEqual(routeInput('1.1.1.0/24', 'AS13335'), { mode: 'prefix', prefix: '1.1.1.0/24', asn: 13335 });
  assert.deepEqual(routeInput('2606:4700::/32', '13335'), { mode: 'prefix', prefix: '2606:4700::/32', asn: 13335 });
  for (const pair of [
    ['1.1.1.0/24', ''],
    ['1.1.1.1/24', 'AS1'],
    ['1.1.1.1', 'AS1'],
    ['example.org', ''],
    ['::/0', 'AS4294967296'],
    ['::/0', '0'],
  ])
    assert.equal(routeInput(pair[0], pair[1]), null);
});
test('AD is only counted for successful answers and CD is corroboration for SERVFAIL', () => {
  const ok = { status: 0, answers: [], ad: true, nsec: null };
  assert.equal(dnsState(ok, null), 'validated');
  assert.equal(dnsState({ ...ok, status: 3 }, null), 'missing');
  assert.equal(dnsState({ ...ok, ad: false }, null), 'unverified');
  assert.equal(dnsState({ ...ok, status: 2 }, ok), 'suspect');
  assert.equal(dnsState(null, ok), 'unknown');
  assert.equal(dnsState({ ...ok, status: 2 }, null), 'unknown');
  assert.deepEqual(zoneNames('www.example.co.jp'), ['.', 'jp', 'co.jp', 'example.co.jp', 'www.example.co.jp']);
});

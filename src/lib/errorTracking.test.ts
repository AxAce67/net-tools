import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maskAddresses } from './errorTracking.ts';

test('addresses never leave in an error message', () => {
  assert.equal(maskAddresses('connect ECONNREFUSED 203.0.113.7:443'), 'connect ECONNREFUSED [ip]:443');
  for (const ip of ['2001:db8:1:2:3:4:5:6', '2001:db8::1', 'fe80::1', '::1', '2001:db8:abcd::ff']) assert.equal(maskAddresses(`to ${ip} failed`), 'to [ip] failed');
});

test('ordinary text and times stay', () => {
  assert.equal(maskAddresses('TypeError: x is undefined at line 12:34'), 'TypeError: x is undefined at line 12:34');
});

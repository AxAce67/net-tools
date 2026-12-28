import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flagOf } from './flag.ts';

test('flags from country codes', () => {
  assert.equal(flagOf('JP'), '🇯🇵');
  assert.equal(flagOf('us'), '🇺🇸');
  for (const code of ['', 'JPN', '4x', null, undefined]) assert.equal(flagOf(code), null);
});

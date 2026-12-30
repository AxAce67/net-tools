import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readingTips } from './readingTips.ts';
import { ME_TESTS } from '../components/me/tests.ts';
import { TOOLS, EXTRA_TOOLS } from '../components/lookup/tools.ts';

test('every tool and connection test has a Japanese and English explanation', () => {
  const keys = [...ME_TESTS, ...TOOLS, ...EXTRA_TOOLS];
  assert.deepEqual(Object.keys(readingTips).sort(), keys.sort());
  for (const key of keys) {
    assert.ok(readingTips[key].length > 0);
    for (const tip of readingTips[key]) assert.ok(tip.every((text) => text.trim().length > 0));
  }
});

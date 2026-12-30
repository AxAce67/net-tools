import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSubdomains } from './server/subdomains.ts';
import { ERROR_STATUS } from './diagnostics.ts';

test('a certificate log outage never reports an empty result or an invalid target', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(findSubdomains('example.invalid'), { message: 'ct_unavailable' });
  assert.equal(ERROR_STATUS.ct_unavailable, 503);
});

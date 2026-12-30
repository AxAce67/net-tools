import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resultCache } from './resultCache.ts';

test('share work, count TTL from completion and refresh explicitly', async () => {
  let now = 0;
  let runs = 0;
  const cache = resultCache<number>(2, () => now);
  const read = () => cache.get('a', 10, async () => {
    now += 50;
    return ++runs;
  });
  assert.deepEqual(await Promise.all([read(), read()]), [1, 1]);
  now += 9;
  assert.equal(await read(), 1);
  now++;
  assert.equal(await read(), 2);
  cache.forget('a');
  assert.equal(await read(), 3);
});

test('failures are retryable and expired entries do not displace live results on reload', async () => {
  let now = 0;
  const cache = resultCache<number>(2, () => now);
  let runs = 0;
  const read = (key: string, ttl = 10) => cache.get(key, ttl, async () => ++runs);
  await assert.rejects(cache.get('a', 10, async () => { throw Error('offline'); }));
  assert.equal(await read('a'), 1);
  await read('b', 1);
  now++;
  await read('b');
  assert.equal(await read('a'), 1);
  await read('c');
  assert.equal(await read('a'), 5);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docs } from './apiDocs.ts';
import { apiUrl, methods, type Method } from './publicApi.ts';

test('each published method has a bilingual page, matching parameters and an example', () => {
  assert.deepEqual(Object.keys(docs).sort(), Object.keys(methods).sort());
  for (const key of Object.keys(methods) as Method[]) {
    const [ja, en, summaryJa, summaryEn, queryJa, queryEn, response] = docs[key];
    assert.ok(ja && en && summaryJa && summaryEn);
    assert.ok(Object.keys(response).length);
    const url = new URL(apiUrl(key, methods[key][1]), 'https://example.org');
    assert.equal(url.searchParams.has('q'), !!queryJa);
    assert.equal(url.searchParams.has('q'), !!queryEn);
  }
});

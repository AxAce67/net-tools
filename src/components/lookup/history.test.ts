import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, changes, readHistory, target, type Entry } from './history.ts';

const entry: Entry = { tool: 'propagation', query: 'example.org', parameters: { type: 'A' }, receivedAt: new Date(0).toISOString(), data: {} };

test('history keeps distinct targets and options separate', () => {
  assert.notEqual(target(entry), target({ ...entry, parameters: { type: 'AAAA' } }));
  assert.notEqual(target(entry), target({ ...entry, query: 'example.com' }));
  assert.notEqual(target(entry), target({ ...entry, tool: 'dns' }));
});

test('history deduplicates navigation, bounds size and rejects oversized snapshots', () => {
  let items: Entry[] = [];
  for (let i = 0; i < 21; i++) items = addEntry(items, { ...entry, query: String(i) });
  assert.equal(items.length, 20);
  assert.equal(items.at(-1)?.query, '1');
  assert.deepEqual(addEntry(items, items[0]), items);
  assert.throws(() => addEntry(items, { ...entry, data: { value: 'x'.repeat(1_000_000) } }));
  assert.equal(items.length, 20);
});

test('invalid stored entries never become lookup links', () => {
  assert.deepEqual(readHistory('{'), []);
  assert.deepEqual(readHistory(JSON.stringify([null, { ...entry, tool: '../' }, { ...entry, parameters: { q: 'other' } }, entry])), [entry]);
});

test('DNS comparisons distinguish changed records from rotation and TTL', () => {
  const a = { ...entry, data: { values: ['a', 'b'], ttl: 22 } };
  const b = { ...entry, data: { values: ['b', 'a'], ttl: 12 } };
  assert.deepEqual(changes(a, b), []);
  assert.equal(changes(a, b, true).length, 3);
  const dns = { ...entry, tool: 'dns' as const, parameters: {} };
  const records = (values: string[]) => ({ ...dns, data: { records: { A: values.map((data) => ({ data, ttl: 12 })) } } });
  assert.deepEqual(changes(records(['a','b']), records(['b','a'])), []);
  assert.equal(changes(records(['a']), records(['b']))[0].path, 'records.A[0].data');
});

test('HTTP shows status, optional timing and headers, TLS distinguishes null and missing', () => {
  const http = { ...entry, tool: 'http' as const, parameters: {} };
  const a = { ...http, data: { hops: [{ status: 301, ms: 1, headers: [['date', 'today']] }] } };
  const b = { ...http, data: { hops: [{ status: 200, ms: 3, headers: [] }] } };
  assert.deepEqual(changes(a, b).map((v) => v.path), ['hops[0].status']);
  assert.ok(changes(a, b, true).length > 1);
  const tls = { ...http, tool: 'ssl' as const };
  assert.deepEqual(changes(tls, { ...tls, data: { issuer: null } }), [{ path: 'issuer', before: undefined, after: 'null' }]);
});

test('compare measurements by region even when responses change order', () => {
  const jp = { region: 'jp', values: ['a'] };
  const sg = { region: 'sg', values: ['b'] };
  const a = { ...entry, data: { results: [jp, sg] } };
  const b = { ...entry, data: { results: [sg, { ...jp, values: ['c'] }] } };
  assert.deepEqual(changes(a, b).map((v) => v.path), ['results.jp.values[0]']);
});

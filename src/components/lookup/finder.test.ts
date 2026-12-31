import test from 'node:test';
import assert from 'node:assert/strict';
import { favorites, search, matches } from './finder.ts';
import { historyHref, readHistory, target } from './history.ts';

test('favorites only retain known tools and tests once', () => {
  assert.deepEqual(favorites('["dns",1,"speed","dns","site","../"]'), ['dns', 'speed']);
  assert.deepEqual(favorites('{'), []);
});

test('finder ranks names ahead of descriptions and matches symptoms across languages', () => {
  const entries = ['dnssec', 'speed', 'dns', 'site'].map((id) => ({ id, name: id, description: 'DNS' }));
  assert.equal(search(entries, ' ＤＮＳ ')[0].id, 'dns');
  assert.equal(search(entries, 'ネットが遅い')[0].id, 'speed');
  assert.equal(search(entries, 'site down')[0].id, 'site');
  assert.equal(matches('DNS example', 'dns www.example.org'), true);
  assert.deepEqual(search(entries, 'unknown'), []);
});

test('history preserves RPKI options, rejects foreign parameters and keeps connection measurements manual', () => {
  const item = { tool: 'rpki', query: '1.1.1.0/24', parameters: { asn: 'AS13335' }, receivedAt: new Date(0).toISOString(), data: {} };
  const rows = readHistory(
    JSON.stringify([item, { ...item, tool: 'dnssec' }, { ...item, tool: 'speed', parameters: {} }, { ...item, tool: 'constructor' }]),
  );
  assert.equal(rows.length, 2);
  assert.equal(historyHref('ja', rows[0]), '/ja/rpki?asn=AS13335&q=1.1.1.0%2F24');
  assert.notEqual(target(rows[0]), target({ ...rows[0], parameters: { asn: 'AS1' } }));
  assert.equal(historyHref('en', rows[1]), '/en/me/speed');
});

test('new calculators are searchable in the sidebar and quick search', () => {
  const entries = ['epoch', 'v6split', 'bdp', 'cron'].map(id => ({id, name:id, description:''}));
  for (const [query,id] of [['ＴＩＭＥＳＴＡＭＰ','epoch'], ['ipv6 分割','v6split'], ['tcp window','bdp'], ['schedule','cron']]) {
    assert.equal(search(entries,query)[0]?.id,id);
  }
});

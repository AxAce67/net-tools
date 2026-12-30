import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregate, range, overlap, international, macPrefix, ipv6Forms, inspectUrl, harRows } from './utilities.ts';
import { readProgress } from './progress.ts';
import { highlights } from '../components/lookup/highlights.ts';

test('exact CIDR union includes mixed families, host bits and upper boundary', () => {
  assert.deepEqual(aggregate('192.0.2.129/25,192.0.2.0/25 192.0.2.5 ::/1 8000::/1'), ['192.0.2.0/24', '::/0']);
  assert.deepEqual(aggregate('192.0.2.1 192.0.2.2'), ['192.0.2.1/32', '192.0.2.2/32']);
  assert.deepEqual(range('192.0.2.5 - 192.0.2.10'), ['192.0.2.5/32', '192.0.2.6/31', '192.0.2.8/31', '192.0.2.10/32']);
  assert.equal(range('::/0')[1], String(BigInt(1) << BigInt(128)) + ' IP');
  assert.throws(() => range('::1 - ::'));
  assert.equal(overlap('::/0 ::1')?.network, '::1/128');
  assert.equal(overlap('::/0 0.0.0.0/0'), null);
  assert.equal(ipv6Forms('2001:0DB8:0:0:0:0:0:1')[0], '2001:db8::1');
});
test('IDN, OUI and URL components', () => {
  assert.equal(international('例え.テスト')[1], 'xn--r8jz45g.xn--zckzah');
  assert.equal(international('xn--r8jz45g.xn--zckzah')[0], '例え.テスト');
  assert.throws(() => international('host/path'));
  assert.equal(macPrefix('001b.6300.0001').prefix, '001B63');
  assert.ok(macPrefix('02:00:00:11:22:33').local);
  assert.throws(() => macPrefix('AA:BB:CC:DD'));
  assert.deepEqual(inspectUrl('https://example.org/?a=1&a=2').slice(4, 6), [
    ['? a', '1'],
    ['? a', '2'],
  ]);
});
test('HAR summaries omit credentials, headers, query and body', () => {
  const rows = harRows(
    JSON.stringify({
      log: {
        entries: [
          {
            request: { method: 'GET', url: 'https://user:secret@example.org/test?q=secret', headers: ['secret'] },
            response: { status: 200, content: 'secret' },
            time: 53,
          },
        ],
      },
    }),
  );
  assert.deepEqual(rows, [{ method: 'GET', path: 'example.org/test', status: 200, ms: 53 }]);
  assert.throws(() => harRows('{}'));
});
test('progress handles split UTF-8 frames, rejects incomplete streams', async () => {
  const bytes = new TextEncoder().encode('{"progress":{"region":"jp","values":["日本"]}}\n{"result":{"ok":true}}\n');
  const stream = (n: number) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes.slice(0, n)) c.enqueue(Uint8Array.of(b));
        c.close();
      },
    });
  const rows: unknown[] = [];
  assert.deepEqual(await readProgress(stream(bytes.length), (r) => rows.push(r)), { ok: true });
  assert.deepEqual(rows, [{ region: 'jp', values: ['日本'] }]);
  await assert.rejects(readProgress(stream(2), () => {}));
});
test('history does not render malformed objects and retains zero readings', () => {
  const item = { tool: 'http' as const, query: 'a', parameters: {}, receivedAt: '', data: { final: { status: {} }, totalMs: 0 } };
  assert.equal(highlights(item, true), '0 ms');
});

test('saved ping uses the same mean as the main table and labels each site', () => {
  const data = { results: [{ region:'jp', times:[1,1,4], medianMs:1, lossPct:0 }, {region:'us',times:[],lossPct:100}] };
  assert.equal(highlights({tool:'ping',data,receivedAt:'',parameters:{},query:'example.org'},true,{jp:'大阪',us:'フェニックス'}),
    '大阪  2.00 ms · 損失 0%\nフェニックス  — · 損失 100%');
});

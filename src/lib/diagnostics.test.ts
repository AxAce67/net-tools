import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOOLS, toolsFor } from '../components/lookup/tools.ts';
import { ja } from '../i18n/ja.ts';
import { en } from '../i18n/en.ts';
import { DIAGNOSTICS, diagnosticMetadata, diagnosticUrl, ERROR_STATUS, type Diagnostic } from './diagnostics.ts';
import { prepare } from './server/diagnosticInput.ts';
import { diagnosticRequest } from './server/cache.ts';
import { reasonOf } from './server/diagnosticError.ts';

function input<K extends Diagnostic>(tool: K, q: string, extra = {}) {
  const result = prepare(tool, new URLSearchParams({ q, ...extra }));
  if ('error' in result) assert.fail(result.error);
  return result;
}

test('all web tools and secondary diagnostics have routes and matching input support', () => {
  assert.deepEqual(Object.keys(DIAGNOSTICS).sort(), [...TOOLS, 'route', 'smtp', 'world'].sort());
  for (const tool of TOOLS) {
    assert.deepEqual(prepare(tool, new URLSearchParams()), { error: 'invalid' });
    for (const target of ['example.org', '1.1.1.1', 'AS13335']) {
      const result = prepare(tool, new URLSearchParams({ q: target }));
      assert.equal(!('error' in result), toolsFor(target).includes(tool), tool + ' ' + target);
    }
  }
});

test('canonicalize hosts and ASNs, preserve the full HTTP target and reject credentials', () => {
  assert.equal(input('dns', 'https://EXAMPLE.org./a?p=1').target, 'example.org');
  assert.equal(input('bgp', 'as000123').target, 'AS123');
  assert.equal(input('dns', 'https://[2001:db8::1]/').target, '2001:db8::1');
  assert.equal(input('http', 'example.org/a?p=1').query.url.href, 'https://example.org/a?p=1');
  for (const q of ['https://user:secret@example.org', 'https://example.org:9000']) {
    assert.deepEqual(prepare('http', new URLSearchParams({ q })), { error: 'invalid' });
  }
});

test('forward only declared options and preserve tool-specific defaults', () => {
  assert.equal(diagnosticUrl('ping', 'example.org', { kind: 'route', q: 'other', family: '6' }), '/api/measure?kind=ping&q=example.org&family=6');
  assert.equal(diagnosticUrl('route', 'example.org'), '/api/measure?kind=route&q=example.org');
  assert.deepEqual(input('mail', 'example.org', { selector: ' DKIM ' }).options, { selector: 'dkim' });
  assert.deepEqual(input('mail', 'example.org', { selector: 'x:y' }).options, {});
  assert.deepEqual(input('propagation', 'example.org', { type: 'bad' }).options, { type: 'A' });
  assert.deepEqual(input('world', 'example.org', { kind: 'dns', type: 'txt', family: '6' }).options, { kind: 'dns', type: 'TXT' });
  assert.deepEqual(prepare('world', new URLSearchParams('q=example.org&kind=dns&type=bad')), { error: 'invalid' });
  assert.deepEqual(prepare('world', new URLSearchParams('q=1.1.1.1&kind=dns')), { error: 'unsupported' });
});

test('world lookups share one charge per normalized target and option set', async () => {
  let calls = 0;
  const load = async () => {
    calls++;
    return { kind: 'dns' as const, results: [] };
  };
  const read = (q: string, type: string) => diagnosticRequest('world', input('world', q, { kind: 'dns', type }), load);
  const first = read('EXAMPLE.org', 'a');
  const second = read('example.org.', 'A');
  assert.equal(first.state, 'miss');
  assert.equal(second.state, 'shared');
  await Promise.all([first.result, second.result]);
  assert.equal(read('example.org', 'A').state, 'hit');
  await read('example.org', 'AAAA').result;
  assert.equal(calls, 2);
});

test('live measurements bypass caching and failures never become successful cache hits', async () => {
  const propagation = input('propagation', 'example.org');
  const read = () => diagnosticRequest('propagation', propagation, async () => ({ name: 'example.org', type: 'A', results: [] }));
  assert.equal(read().state, 'bypass');
  assert.equal(read().state, 'bypass');
  const missing = () => diagnosticRequest('whois', input('whois', 'example.org'), async () => { throw Error('not_found'); });
  for (let n = 0; n < 2; n++) {
    const lookup = missing();
    assert.equal(lookup.state, 'miss');
    await assert.rejects(lookup.result, /not_found/);
  }
});

test('errors use localized codes, keep blocked-address precedence and hide upstream text', () => {
  for (const code of Object.keys(ERROR_STATUS)) {
    assert.ok(ja.lookup.errors[code] && en.lookup.errors[code], code);
  }
  assert.equal(reasonOf(new Error('fetch failed', { cause: new Error('CERT_HAS_EXPIRED') }), 'connect_failed'), 'certificate_invalid');
  assert.equal(reasonOf(new Error('ENOTFOUND', { cause: new Error('blocked_address') }), 'lookup_failed'), 'blocked_address');
  assert.equal(reasonOf(new Error('private upstream detail'), 'connect_failed'), 'connect_failed');
});

test('read diagnostic timing alongside other metrics and tolerate older servers', () => {
  assert.deepEqual(diagnosticMetadata(new Headers()), { cache: null, serverMs: null });
  assert.deepEqual(diagnosticMetadata(new Headers({ 'server-timing': 'other;dur=12, diagnostic;dur=2.5', 'x-diagnostic-cache': 'hit' })), { cache: 'hit', serverMs: 2.5 });
});

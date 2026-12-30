import { test } from 'node:test';
import assert from 'node:assert/strict';
import { examples, localReport } from './labs.ts';
import { report, watches, type Sample } from './watch.ts';
import { apiUrl, methods, spec } from './publicApi.ts';
import { LABS } from '../components/lookup/tools.ts';
test('every lab has an example and local examples produce results', () => {
  assert.deepEqual([...LABS].sort(), Object.keys(examples).sort());
  for (const tool of LABS)
    if (!['dnscompare', 'asncompare', 'socket', 'bimi', 'mtasts', 'caa', 'ogp', 'sitemap'].includes(tool))
      assert.ok(localReport(tool, examples[tool], true).length);
});
test('address planning respects the parent prefix', () => {
  assert.match(localReport('vlsm', examples.vlsm, false)[1], /^192.0.2.128\/26/);
  assert.throws(() => localReport('vlsm', '10.0.0.0/24 255', false));
  assert.equal(localReport('ipformat', '::1', true)[2], 'DEC · 1');
  assert.deepEqual(localReport('bdp', '100 50', false), ['625 kB', '625,000 B']);
  assert.throws(() => localReport('mss', '1500 -50', false));
});
test('cookie and authorization values excluded from output', () => {
  assert.doesNotMatch(localReport('cookies', 'Set-Cookie: sid=PRIVATE; Secure', false)[0], /PRIVATE/);
  assert.doesNotMatch(localReport('headers', 'Authorization: PRIVATE', false)[0], /PRIVATE/);
});
test('monitor reports each threshold crossing once and preserves last DNS on failure', () => {
  const s: Sample = { dns: ['A 1.1.1.1'], errors: [], domain: null, tls: '2030-02-01', time: Date.parse('2030-01-01') };
  const next = { ...s, time: Date.parse('2030-01-26') };
  assert.deepEqual(report(s, next), ['tls · 6d']);
  assert.deepEqual(report(next, next), []);
  assert.deepEqual(report(s, { ...s, dns: [], errors: ['DNS'] }), ['⚠ DNS']);
  assert.deepEqual(watches('[{"host":"test.invalid","log":[null]}]'), []);
});
test('public API spec covers only allowed endpoints and queries are encoded', () => {
  assert.deepEqual(
    Object.keys(spec().paths),
    Object.keys(methods).map((k) => '/' + k),
  );
  assert.equal(apiUrl('rpki', '1.1.1.0/24', '13335'), '/api/v1/rpki?q=1.1.1.0%2F24&asn=13335');
  assert.equal(apiUrl('ip', 'secret'), '/api/v1/ip');
});

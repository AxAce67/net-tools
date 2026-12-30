// Smoke test a running local app. Only --live or --details contacts external services.
import assert from 'node:assert/strict';
import { DIAGNOSTICS, diagnosticMetadata, diagnosticUrl } from '../src/lib/diagnostics.ts';

const base = new URL('http://localhost:3000');
base.port = process.env.PORT || '3000';

async function request(path, status, cache) {
  const response = await fetch(new URL(path, base), {
    headers: { 'User-Agent': 'curl/8.0' },
    redirect: 'error',
    signal: AbortSignal.timeout(45_000),
  });
  assert.equal(response.status, status, path);
  const meta = diagnosticMetadata(response.headers);
  assert.ok(meta.serverMs !== null && meta.serverMs >= 0, path);
  assert.ok(response.headers.get('cache-control')?.includes('no-store'), path);
  if (cache) assert.equal(meta.cache, cache, path);
  return { response, meta };
}

for (const tool of Object.keys(DIAGNOSTICS)) {
  const { response } = await request(diagnosticUrl(tool, ''), 400, 'bypass');
  assert.deepEqual(await response.json(), { error: 'invalid' }, tool);
}
const unsupported = await request('/api/mail?q=AS13335', 400, 'bypass');
assert.deepEqual(await unsupported.response.json(), { error: 'unsupported' });
const cli = await request('/ja/mail/AS13335?plain', 400, 'bypass');
assert.match(await cli.response.text(), /AS13335/);
console.log('All diagnostic routes and CLI passed input, error and header checks.');

if (process.argv.includes('--live')) {
  const read = async (q) => {
    const { response, meta } = await request(diagnosticUrl('dns', q), 200);
    const body = await response.json();
    assert.equal(body.kind, 'domain');
    assert.equal(body.domain, 'example.org');
    assert.ok(body.records.A?.length);
    return { body, meta };
  };
  const pair = await Promise.all([read('EXAMPLE.ORG.'), read('example.org')]);
  assert.deepEqual(pair[0].body, pair[1].body);
  const states = pair.map((r) => r.meta.cache);
  assert.ok(states.every((state) => ['miss', 'shared', 'hit'].includes(state)));
  assert.ok(states.filter((state) => state === 'miss').length <= 1);
  const again = await read('example.org');
  assert.equal(again.meta.cache, 'hit');
  assert.deepEqual(again.body, pair[0].body);
  const terminal = await request('/ja/dns/example.org?plain', 200);
  assert.ok((await terminal.response.text()).includes(again.body.records.A[0].data));
  console.log('DNS API and CLI passed. Cache states:', ...states, again.meta.cache, terminal.meta.cache);
}

if (process.argv.includes('--details')) {
  const get = async (tool, q) => (await request(diagnosticUrl(tool, q), 200)).response.json();
  const [dns, http, ssl] = await Promise.all([
    get('dns', 'example.org'), get('http', 'http://github.com'), get('ssl', 'example.org'),
  ]);
  assert.deepEqual(dns.delegation.steps.map((step) => step.name), ['.', 'org', 'example.org']);
  assert.ok(dns.delegation.steps.every((step) => step.agrees === null || step.delegated?.length));
  assert.equal(http.totalMs, http.hops.reduce((sum, hop) => sum + hop.timing.total, 0));
  assert.ok(http.hops.length >= 2 && http.httpsRedirect);
  for (const hop of http.hops) {
    const { dns, tcp, tls, wait, total } = hop.timing;
    assert.equal(total, dns + tcp + (tls ?? 0) + wait);
    assert.equal(tls === null, hop.url.startsWith('http:'));
    assert.equal(hop.ms, total - dns);
    assert.ok(hop.headers.every(([name]) => name !== 'set-cookie'));
  }
  assert.equal(ssl.authorized, true);
  assert.equal(ssl.chain[0].link, 'verified');
  assert.equal(ssl.chain[0].validity, 'current');
  console.log('DNS referrals:', dns.delegation.steps.slice(1).map((s) => s.agrees));
  console.log('HTTP phases:', http.hops.map((hop) => hop.timing));
  console.log('Certificate links:', ssl.chain.map((cert) => cert.link));
}

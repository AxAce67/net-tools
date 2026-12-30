// Use only fixed public examples for the opt-in live checks.
import assert from 'node:assert/strict';

const base = new URL(process.env.PREVIEW_URL || 'http://localhost:3000');
async function read(kind, q = '', status = 200) {
  const response = await fetch(new URL('/api/insights?' + new URLSearchParams({ kind, q }), base), {
    signal: AbortSignal.timeout(30000), redirect: 'error',
  });
  assert.equal(response.status, status, kind);
  assert.match(response.headers.get('cache-control'), /no-store/);
  return response.json();
}

for (const [kind, q, error] of [
  ['constructor','example.org','invalid'], ['dns','1.1.1.1','invalid'], ['paths','example.org','invalid'],
  ['protocols','127.0.0.1','blocked_address'], ['mtu','::1','blocked_address'], ['mtu','10.1.1.1','blocked_address'],
]) {
  assert.deepEqual(await read(kind, q, 400), { error });
}
console.log('Insight inputs and private addresses OK');

if (process.argv.includes('--live')) {
  const dns = await read('dns','example.org');
  assert.equal(dns.length,4);
  assert.ok(dns.every(r=>r.samples.length <= 3 && r.samples.every(ms=>ms>=0)));
  assert.ok(dns.some(r=>r.last?.status==='NOERROR' && r.last.addresses.length));
  const protocols = await read('protocols','example.org');
  assert.ok(protocols.tcp?.status);
  if (protocols.quic) assert.match(protocols.quic.version,/^HTTP\/3/);
  const paths = await read('paths','1.1.1.1');
  assert.equal(paths.length,3);
  assert.ok(paths.some(r=>r.paths?.length));
  const clock = await read('clock');
  assert.ok(clock.end >= clock.start);
  assert.ok(['ntp-sg.aki.sh', 'ntp-us.aki.sh'].includes(clock.server));
  assert.deepEqual(clock.peers.map(p => p.server), ['ntp-sg.aki.sh', 'ntp-us.aki.sh']);
  assert.ok(clock.sample?.stratum >= 1 && clock.sample.stratum <= 15, 'No valid NTP sample');
  console.log({ resolvers:dns.map(r=>[r.resolver,r.samples.length]), tcp:protocols.tcp?.version, quic:protocols.quic?.version, snapshots:paths.filter(r=>r.paths?.length).length, ntp:!!clock.sample });
}

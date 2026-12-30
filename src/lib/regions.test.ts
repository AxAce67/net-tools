import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ja } from '../i18n/ja.ts';
import { en } from '../i18n/en.ts';
import { AGENTS } from './agents.ts';
import { agentReply, dnsReply, healthReply, pingReply, probeRegion, routeReply } from './server/agentClient.ts';
import { CASES, judge } from './selfCheckCases.ts';
import { pingVerdict, propagationVerdict } from './verdicts.ts';

const address = '1.1.1.1';
const ping = (times: number[]) => pingReply({ address, sent: 4, received: times.length, times })!;
const web = async () => new Response(null, { status: 204 });
const healthy = async () => Response.json({ region: 'jp', ok: true });
const denied = async () => Response.json({ error: 'forbidden' }, { status: 403 });

test('loss, median and jitter distinguish a silent target from an unmeasured one', () => {
  const r = ping([10, 50, 20, 20]);
  assert.equal(r.medianMs, 20);
  assert.equal(r.jitterMs, 23.333);
  assert.deepEqual(r.times, [10, 50, 20, 20]);
  assert.equal(ping([1]).jitterMs, null);
  assert.equal(ping([1]).lossPct, 75);
  assert.equal(ping([]).medianMs, null);
  assert.equal(ping([]).lossPct, 100);
  assert.equal(pingReply({ address, sent: 4, received: 2, times: [1] }), null);
  assert.equal(ping([NaN]), null);
});

test('only complete ping results get a green verdict', () => {
  const rows = AGENTS.map(({ region }) => ({ region, location: null, ...ping([1, 2, 3, 4]) }));
  const m = ja.lookup.measure;
  const verdict = (results: Parameters<typeof pingVerdict>[0]) => pingVerdict(results, m, ja.common.regions);
  assert.equal(verdict(rows).tone, 'good');
  assert.equal(verdict([rows[0]]).tone, 'warn');
  assert.equal(verdict([{ ...rows[0], ...ping([1]) }, ...rows.slice(1)]).headline, m.reachLoss);
  assert.equal(verdict([{ ...rows[0], ...ping([]) }]).headline, m.partialSilent);
  assert.equal(verdict(rows.map((r) => ({ ...r, error: 'busy' }))).headline, m.failed);
});

test('reject cross-region and malformed replies, preserve known failures only', async () => {
  assert.equal((await agentReply('us', healthy, healthReply)).error, 'invalid_response');
  assert.equal((await agentReply('jp', async () => new Response('not json'), healthReply)).error, 'invalid_response');
  assert.equal((await agentReply('jp', async () => new Response(null, { status: 429 }), healthReply)).error, 'busy');
  const internal = async () => Response.json({ error: 'sensitive details' }, { status: 502 });
  assert.deepEqual(await agentReply('jp', internal, healthReply), { error: 'measure_failed' });
  assert.equal(routeReply({ address, hubs: [{ hop: 1, loss: 111 }] }), null);
  assert.ok(routeReply({ address, hubs: [{ hop: 1, host: null, loss: 100, avg: 0, best: 0, worst: 0 }] }));
  for (const key of ['busy', 'forbidden', 'measure_failed', 'server_down', 'invalid_response', 'agent_timeout']) {
    assert.ok(ja.lookup.errors[key] && en.lookup.errors[key]);
  }
});

test('health can succeed while the actual DNS request is refused', async () => {
  const row = await probeRegion('jp', web, healthy, denied);
  assert.ok(row.control.ok && row.publicPing.ok);
  assert.equal(row.measurement?.error, 'forbidden');
  const check = CASES.find((item) => item.path === 'regions')!;
  assert.match(judge(check, 503, { results: [row] })!, /jp \(forbidden\)/);
});

test('skip measurement when health times out, keep public endpoint status', async () => {
  let calls = 0;
  const row = await probeRegion('jp', web, async () => { throw Object.assign(Error(), { name: 'TimeoutError' }); }, async () => {
    calls++;
    return healthy();
  });
  assert.equal(row.control.error, 'agent_timeout');
  assert.ok(row.publicPing.ok);
  assert.equal(row.measurement, null);
  assert.equal(calls, 0);
});

test('the fixed DNS probe checks the answer, not just the status code', async () => {
  const dns = (values: string[]) => async () => Response.json({ region: 'jp', name: 'one.one.one.one', type: 'A', ttl: 0, values });
  assert.ok((await probeRegion('jp', web, healthy, dns([address]))).measurement?.ok);
  assert.equal((await probeRegion('jp', web, healthy, dns(['1.0.0.1']))).measurement?.error, 'invalid_response');
  assert.equal(dnsReply('example.org', 'A')({ name: 'example.org', type: 'A', values: ['::1'], ttl: 3 }), null);
  const empty = AGENTS.map(({ region }) => ({ region, values: [], rcode: 'ENODATA' }));
  assert.equal(propagationVerdict(empty, ja.lookup.measure).headline, ja.lookup.measure.noRecords);
});

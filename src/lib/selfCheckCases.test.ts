import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CASES, judge } from './selfCheckCases.ts';

const named = (name: string) => CASES.find((c) => c.name === name)!;

test('a right answer passes, a wrong one says what is wrong', () => {
  const ping = named('Ping from the regions');
  const from = (...regions: string[]) => ({ results: regions.map((region) => ({ region, received: 4 })) });
  assert.equal(judge(ping, 200, from('jp', 'us', 'sg')), null);
  assert.equal(judge(ping, 200, from('jp')), 'us, sg did not answer');
  assert.equal(judge(named('WHOIS free .jp'), 404, { error: 'not_found' }), null);
  assert.equal(judge(named('WHOIS free .jp'), 200, {}), 'HTTP 200');
  assert.equal(judge(named('DNS'), 422, { error: 'dns_failed' }), 'HTTP 422 (dns_failed)');
});

test('an answer of another shape fails instead of throwing', () => {
  for (const item of CASES) for (const data of [{}, null, { results: [] }]) assert.ok(judge(item, item.status ?? 200, data), item.name);
});

test('names are unique', () => {
  assert.equal(new Set(CASES.map((c) => c.name)).size, CASES.length);
});

test('the clock endpoint must have a usable NTP reply even when HTTP succeeds', () => {
  const clock = named('NTP');
  const server = 'ntp-sg.aki.sh';
  assert.ok(judge(clock, 200, { server, sample: null }));
  assert.ok(judge(clock, 200, { server, sample: { stratum: 16, delay: 1 } }));
  assert.equal(judge(clock, 200, { server, sample: { stratum: 2, delay: 0 } }), null);
});

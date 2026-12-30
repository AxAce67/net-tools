import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordSet, requireAnswer, type DohResult } from './server/doh.ts';
import { dnsConsistent, dnsVerdict, propagationVerdict } from './verdicts.ts';
import { ja } from '../i18n/ja.ts';

function reply(status: number): DohResult {
  return { status, ad: false, nsec: null, answers: [] };
}

test('partial DNS failure preserves other answers and separates empty from unknown', async () => {
  const data = await recordSet('example.org', async (name, type) => {
    if (type === 'A') throw Error('timeout');
    if (type === 'MX') return reply(2);
    if (type === 'DS') return reply(5);
    if (type === 'TXT') return { ...reply(0), answers: [{ name, type, ttl: 60, data: '"first" "second"' }] };
    return reply(0);
  });
  assert.equal(data.statuses.A, 'UNAVAILABLE');
  assert.equal(data.validated, null);
  assert.equal(data.records.MX, null);
  assert.equal(data.statuses.MX, 'SERVFAIL');
  assert.equal(data.statuses.DS, 'REFUSED');
  assert.deepEqual(data.records.AAAA, []);
  assert.equal(data.records.TXT?.[0].data, 'firstsecond');
  const result = dnsVerdict({
    ...data, kind: 'domain', domain: 'example.org', status: data.statuses.A, compare: [], authoritative: [], delegation: { steps: [], truncated: false },
    dnssec: { signed: null, validated: null, broken: false, zone: null },
  }, ja.lookup, 'ja', ja.common.unknown);
  assert.equal(result.headline, ja.lookup.errors.dns_failed);
  assert.equal(result.checks[0].value, ja.common.unknown);
  assert.ok(result.checks[1].value.startsWith(ja.lookup.dns.insufficient));
});

test('total outage is retryable, NXDOMAIN remains an answer', async () => {
  await assert.rejects(recordSet('example.org', async () => { throw Error('timeout'); }), /dns_failed/);
  assert.equal(requireAnswer(reply(3)).status, 3);
  for (const code of [1, 2, 4, 5]) assert.throws(() => requireAnswer(reply(code)), /dns_failed/);
});

test('comparison requires two independent answers and ignores record order', () => {
  const first = { a: ['a', 'b'], aaaa: [] };
  assert.equal(dnsConsistent([]), null);
  assert.equal(dnsConsistent([first, { ...first, error: 'failed' }]), null);
  assert.equal(dnsConsistent([first, { a: ['b', 'a'], aaaa: [] }]), true);
  assert.equal(dnsConsistent([first, { a: ['b'], aaaa: [] }]), false);
});

test('propagation distinguishes missing regions, negative answers and TXT separators', () => {
  const m = ja.lookup.measure;
  const a = { region: 'jp' as const, values: ['x|y'] };
  const us = { region: 'us', error: 'failed' } as const;
  assert.equal(propagationVerdict([us], m).headline, m.failed);
  assert.equal(propagationVerdict([a, us], m).headline, m.oneAnswer);
  assert.equal(propagationVerdict([a, us, { ...a, region: 'sg' }], m).headline, m.sameMeasured);
  assert.equal(propagationVerdict([a, { region: 'us', values: ['x', 'y'] }], m).headline, m.differs);
  assert.equal(propagationVerdict([{ region: 'jp', values: [], rcode: 'ENODATA' }, { region: 'us', values: [], rcode: 'ENOTFOUND' }], m).headline, m.differs);
});

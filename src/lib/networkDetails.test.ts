import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rootCertificates } from 'node:tls';
import { certificateLink } from './server/certPath.ts';
import { delegationPath, referral } from './server/delegation.ts';
import { httpTiming } from './server/httpTiming.ts';

test('accept a parent referral with compressed names, reject a child answer or corrupt pointer', () => {
  const packet = Buffer.from(
    '123480000001000000010000' + // ID, response, one question, one authority
    '076578616d706c65036f72670000020001' + // example.org NS
    'c00c000200010000003c0005026e73c00c', 'hex',
  );
  assert.deepEqual(referral(packet, 0x1234, 'example.org'), ['ns.example.org']);
  assert.throws(() => referral(packet, 0x1234, 'other.org'));
  assert.throws(() => referral(packet.subarray(0, -1), 0x1234, 'example.org'));
  packet[2] = 0x84;
  assert.throws(() => referral(packet, 0x1234, 'example.org'));
  packet[2] = 0x80;
  packet[packet.length - 1] = packet.length - 2;
  assert.throws(() => referral(packet, 0x1234, 'example.org'));
});

test('zone comparison skips non-zone labels and does not use NS records belonging to aliases', async () => {
  const { steps } = await delegationPath('dept.example.org', async (name) => ({
    status: 0, ad: false, nsec: null,
    answers: [{ name: name === 'example.org' ? 'alias.org' : name, type: 'NS', ttl: 60, data: 'NS1.TEST.' }],
  }), async (_, child) => child === 'org' ? ['ns1.test'] : ['ns2.test']);
  assert.deepEqual(steps.map((s) => [s.name, s.agrees]), [['.', null], ['org', true], ['dept.example.org', false]]);
});

test('a silent parent leaves comparison unknown and deep names have bounded fan-out', async () => {
  const path = await delegationPath('a.b.c.d.e.f.g.example.org', async (name) => ({
    status: 0, ad: false, nsec: null,
    answers: [{ name, type: 'NS', ttl: 1, data: 'ns.example.org' }],
  }), async () => { throw Error('timeout'); });
  assert.ok(path.truncated);
  assert.equal(path.steps.length, 8);
  assert.ok(path.steps.every((s) => s.agrees === null));
});

test('phase durations add up, and plaintext has no TLS interval', () => {
  assert.deepEqual(httpTiming(10, 12.4, 18.6, null, 22.8), { dns: 2, tcp: 7, tls: null, wait: 4, total: 13 });
  assert.deepEqual(httpTiming(10, 12.4, 18.6, 21, 22.8), { dns: 2, tcp: 7, tls: 2, wait: 2, total: 13 });
});

test('distinguish self-signatures, different issuers and unreadable certificates', () => {
  const [a, b] = rootCertificates.slice(0, 2).map((pem) => Buffer.from(pem));
  assert.equal(certificateLink(a, undefined), 'selfSigned');
  assert.equal(certificateLink(a, b), 'mismatch');
  assert.equal(certificateLink(Buffer.alloc(0), b), 'unavailable');
});

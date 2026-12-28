// Run with `npm test` (Node's built-in test runner, TypeScript stripped by Node).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cidrContains, classify, expandAddress, formatAddress, maskOf, parseAddress, parseCidr, reverseLabels } from './ip.ts';

const roundTrip = (text: string) => formatAddress(parseAddress(text)!);

test('parses and formats IPv4', () => {
  assert.equal(roundTrip('192.168.10.25'), '192.168.10.25');
  assert.equal(roundTrip('0.0.0.0'), '0.0.0.0');
  assert.equal(roundTrip('255.255.255.255'), '255.255.255.255');
});

test('rejects malformed IPv4', () => {
  for (const bad of ['1.2.3', '256.1.1.1', '01.2.3.4', '1.2.3.4.5', '1..2.3', 'a.b.c.d', '']) assert.equal(parseAddress(bad), null, bad);
});

test('formats IPv6 the RFC 5952 way', () => {
  assert.equal(roundTrip('2001:0db8:0000:0000:0000:ff00:0042:8329'), '2001:db8::ff00:42:8329');
  assert.equal(roundTrip('2001:db8:0:0:1:0:0:1'), '2001:db8::1:0:0:1'); // first of two equal runs
  assert.equal(roundTrip('::'), '::');
  assert.equal(roundTrip('::1'), '::1');
  assert.equal(roundTrip('1:2:3:4:5:6:7:8'), '1:2:3:4:5:6:7:8');
  assert.equal(roundTrip('2001:db8::'), '2001:db8::');
  assert.equal(roundTrip('::ffff:192.0.2.1'), '::ffff:192.0.2.1');
  assert.equal(roundTrip('fe80::1%en0'), 'fe80::1');
  assert.equal(roundTrip('[2001:db8::1]'), '2001:db8::1');
});

test('rejects malformed IPv6', () => {
  for (const bad of ['1::2::3', '12345::', '1:2:3:4:5:6:7:8:9', '::g', '1:2:3:4:5:6:7', ':::']) assert.equal(parseAddress(bad), null, bad);
});

test('expands IPv6', () => {
  assert.equal(expandAddress(parseAddress('2001:db8::1')!), '2001:0db8:0000:0000:0000:0000:0000:0001');
});

test('CIDR parsing and containment', () => {
  const cgnat = parseCidr('100.64.0.0/10')!;
  assert.equal(cidrContains(cgnat, parseAddress('100.127.255.255')!), true);
  assert.equal(cidrContains(cgnat, parseAddress('100.128.0.0')!), false);
  assert.equal(cidrContains(cgnat, parseAddress('::1')!), false);
  assert.equal(parseCidr('10.0.0.0/33'), null);
  assert.equal(parseCidr('2001:db8::/129'), null);
  assert.equal(parseCidr('10.0.0.1')!.prefix, 32);
});

test('masks', () => {
  assert.equal(formatAddress({ family: 4, value: maskOf(4, 22) }), '255.255.252.0');
  assert.equal(formatAddress({ family: 4, value: maskOf(4, 0) }), '0.0.0.0');
  assert.equal(formatAddress({ family: 6, value: maskOf(6, 64) }), 'ffff:ffff:ffff:ffff::');
});

test('classifies special-purpose addresses, most specific first', () => {
  const cases: [string, string][] = [
    ['8.8.8.8', 'global'],
    ['10.1.2.3', 'private'],
    ['100.100.100.100', 'cgnat'],
    ['127.0.0.1', 'loopback'],
    ['169.254.169.254', 'link-local'],
    ['255.255.255.255', 'broadcast'],
    ['240.0.0.1', 'reserved'],
    ['2606:4700::1111', 'global'],
    ['fd7a:115c:a1e0::1', 'unique-local'],
    ['fe80::1', 'link-local'],
    ['::ffff:10.0.0.1', 'ipv4-mapped'],
    ['2001:db8::1', 'documentation'],
  ];
  for (const [ip, scope] of cases) assert.equal(classify(parseAddress(ip)!), scope, ip);
});

test('reverse DNS labels', () => {
  assert.equal(reverseLabels(parseAddress('192.0.2.1')!), '1.2.0.192');
  assert.equal(reverseLabels(parseAddress('2001:db8::1')!), '1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2');
});

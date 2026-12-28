import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exists, type Reply } from './dnsProof.ts';

const reply = (status: number, nsec: string[] | null = null): Reply => ({ status, nsec });

test('"no such name" is believed only when signed: some servers say it of names with others below them', () => {
  assert.equal(exists(reply(3), reply(3)), null);
  assert.equal(exists(reply(0, ['RRSIG', 'NSEC', 'NXNAME']), null), false);
  assert.equal(exists(reply(0, ['RRSIG', 'NSEC', 'TYPE128']), null), false);
});

test('a name that only has others below it', () => {
  assert.equal(exists(reply(0), reply(3)), true);
  assert.equal(exists(reply(0, ['A', 'MX', 'RRSIG', 'NSEC']), null), true);
});

test('servers that call everything empty prove nothing', () => {
  assert.equal(exists(reply(0), reply(0)), null);
  assert.equal(exists(reply(0), null), null);
  assert.equal(exists(reply(2), reply(3)), null);
});

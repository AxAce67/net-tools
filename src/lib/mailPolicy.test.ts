import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dmarcPolicy, dmarcStrength, isDkimKey, spfStrength } from './mailPolicy.ts';
import { isDataCentre, networkKind } from './networkKind.ts';

const spf = (all: string | null, lookups = 3, count = 1) => ({ all, lookups, count, limit: 10 });

test('SPF', () => {
  assert.equal(spfStrength(null), 'missing');
  assert.equal(spfStrength(spf('~')), 'good');
  assert.equal(spfStrength(spf('-', 10)), 'good');
  assert.equal(spfStrength(spf('-', 11)), 'broken');
  assert.equal(spfStrength(spf('-', 3, 2)), 'broken');
  assert.equal(spfStrength(spf('')), 'broken');
  assert.equal(spfStrength(spf('?')), 'weak');
  assert.equal(spfStrength(spf(null)), 'weak');
});

test('DMARC: sp= is for subdomains that inherit the record', () => {
  assert.equal(dmarcPolicy({ p: 'none', sp: 'reject' }, false), 'none');
  assert.equal(dmarcPolicy({ p: 'none', sp: 'Reject' }, true), 'reject');
  assert.equal(dmarcPolicy({ p: 'reject' }, true), 'reject');
  assert.equal(dmarcStrength('none'), 'weak');
  assert.equal(dmarcStrength(null), 'missing');
});

test('a withdrawn DKIM key does not count', () => {
  assert.ok(isDkimKey('v=DKIM1; k=rsa; p=MIGf'));
  assert.ok(isDkimKey('p=MIGf'));
  assert.ok(!isDkimKey('v=DKIM1; p='));
  assert.ok(!isDkimKey('v=DKIM1; p=; t=s'));
});

test('kinds of networks', () => {
  assert.equal(networkKind('Amazon.com, Inc.', 'Enterprise'), 'hosting');
  assert.equal(networkKind('NTT DOCOMO, INC.', 'Cable/DSL/ISP'), 'mobile');
  assert.equal(networkKind('GLBB Japan KK', 'NSP'), 'carrier');
  assert.equal(networkKind('Somebody', null), null);
  assert.ok(!isDataCentre('Lawson, Inc.'));
});

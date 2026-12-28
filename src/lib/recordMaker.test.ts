import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dmarcRecord, isMailbox, parseServers, sendersOf, spfRecord } from './recordMaker.ts';

test('SPF from nothing', () => {
  assert.equal(spfRecord([], [], [], false), 'v=spf1 -all');
  assert.equal(spfRecord([], ['google'], ['ip4:192.0.2.1'], false), 'v=spf1 include:_spf.google.com ip4:192.0.2.1 ~all');
});

test('SPF keeps what is there, merges two records and follows the ticks', () => {
  const now = ['v=spf1 mx include:_spf.google.com include:spf.example.com ?all', 'v=spf1 mx include:sendgrid.net -all'];
  assert.deepEqual(sendersOf(now, []), ['google', 'sendgrid']);
  assert.equal(spfRecord(now, ['google'], [], true), 'v=spf1 mx include:spf.example.com include:_spf.google.com -all');
});

test('an "all" would switch redirect= off, so it becomes an include', () => {
  assert.equal(spfRecord(['v=spf1 redirect=_spf.example.com'], [], [], false), 'v=spf1 include:_spf.example.com ~all');
});

test('without a record, the service that receives the mail is suggested', () => {
  assert.deepEqual(sendersOf([], ['aspmx.l.google.com']), ['google']);
  assert.deepEqual(sendersOf([], ['mx.zoho.com']), ['zoho']);
  assert.deepEqual(sendersOf([], ['mail.example.com']), []);
});

test('server addresses', () => {
  assert.deepEqual(parseServers('192.0.2.1, 2001:db8::/32 198.51.100.0/33 mail'), { terms: ['ip4:192.0.2.1', 'ip6:2001:db8::/32'], wrong: ['198.51.100.0/33', 'mail'] });
});

test('DMARC', () => {
  assert.equal(dmarcRecord({}, 'none', 'a@example.com'), 'v=DMARC1; p=none; rua=mailto:a@example.com');
  assert.equal(dmarcRecord({ v: 'DMARC1', p: 'none', rua: 'mailto:x@example.com', adkim: 's' }, 'reject', 'mailto:x@example.com, y@example.com'), 'v=DMARC1; p=reject; rua=mailto:x@example.com,mailto:y@example.com; adkim=s');
  assert.equal(dmarcRecord({ v: 'DMARC1', p: 'none' }, 'reject', ''), 'v=DMARC1; p=reject');
  assert.ok(isMailbox('a@example.com') && !isMailbox('a@b') && !isMailbox('a b@example.com'));
});

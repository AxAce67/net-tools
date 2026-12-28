import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ja } from '../i18n/ja.ts';
import { CLOUDS, DNS_PROVIDERS, isOwn, MAIL_PROVIDERS, provider, RENTED, RULES, serviceOfTxt } from './server/stackRules.ts';
import { issuerName, runBy } from './verdicts.ts';

test('TXT records name the service they were written for', () => {
  assert.equal(serviceOfTxt('google-site-verification=abc'), 'Google Search Console / Workspace');
  assert.equal(serviceOfTxt('MS=ms12345678'), 'Microsoft 365');
  assert.equal(serviceOfTxt('slack-domain-verification=abc'), 'Slack');
  assert.equal(serviceOfTxt('cursor-domain-verification-gtfwmt=abc'), 'Cursor');
  for (const other of ['v=spf1 -all', 'd25ka488dfqyj6.cloudfront.net', '_0vidyxobp6x350odqhb4fo7fdxhmtq3', 'hello world']) assert.equal(serviceOfTxt(other), null, other);
});

test('companies behind name servers, mail servers and reverse names', () => {
  const name = (host: string, table: [RegExp, string][]) => provider([host], table)?.name ?? null;
  assert.equal(name('ns1.dns.ne.jp', DNS_PROVIDERS), 'さくらインターネット');
  assert.equal(name('dns01.muumuu-domain.com', DNS_PROVIDERS), 'ムームードメイン');
  assert.equal(name('oak.fastlydns.net', DNS_PROVIDERS), 'Fastly');
  assert.equal(name('mx2.spacemail.com', MAIL_PROVIDERS), 'Spacemail');
  assert.equal(name('sv19902.xbiz.ne.jp', RENTED), 'エックスサーバー');
  assert.equal(name('www1234.sakura.ne.jp', RENTED), 'さくらインターネット');
  assert.equal(name('ik1-400-1.vs.sakura.ne.jp', RENTED), null);
  assert.equal(name('ik1-400-1.vs.sakura.ne.jp', CLOUDS), 'さくらの VPS');
  assert.equal(name('mail.example.com', MAIL_PROVIDERS), null);
});

test('a server under the domain itself is its own', () => {
  assert.ok(isOwn('mail.aki.sh', 'aki.sh') && isOwn('aki.sh', 'aki.sh'));
  assert.ok(!isOwn('mail.notaki.sh', 'aki.sh'));
});

test('who runs DNS and mail is never guessed from silence', () => {
  const s = ja.lookup.stack;
  const base = { findings: [], mailServers: ['mail.aki.sh'], mailServer: { host: 'mail.aki.sh', own: true, org: 'SDCC', asn: 38074 }, dnsServer: null } as unknown as Parameters<typeof runBy>[1];
  assert.equal(runBy('mail', base, s, 'ja'), `${s.own}（mail.aki.sh / SDCC）`);
  assert.equal(runBy('mail', { ...base, mailServers: [], mailServer: null }, s, 'ja'), s.noMail);
  assert.equal(runBy('mail', { ...base, mailServers: null, mailServer: null }, s, 'ja'), s.unknown);
  assert.equal(runBy('dns', base, s, 'ja'), s.unknown);
});

test('certificates by the name of the company', () => {
  assert.equal(issuerName({ issuer: 'YE1', authority: "Let's Encrypt" }, 'en'), "Let's Encrypt (YE1)");
  assert.equal(issuerName({ issuer: 'DigiCert Global G3', authority: 'DigiCert' }, 'en'), 'DigiCert Global G3');
});

test('every rule has a name of its own', () => {
  const names = RULES.map((rule) => rule.name);
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
});

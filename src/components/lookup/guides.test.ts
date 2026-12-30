import assert from 'node:assert/strict';
import { test } from 'node:test';
import { en } from '../../i18n/en.ts';
import { ja } from '../../i18n/ja.ts';
import { webAction, detailFor, GUIDE_IDS, GUIDES, isGuide, nextStep, stepHref } from './guides.ts';

test('every step has its question in both languages', () => {
  for (const { lookup } of [ja, en]) for (const id of GUIDE_IDS) assert.equal(lookup.guides[id].steps.length, GUIDES[id].length, id);
});

test('steps follow one another', () => {
  assert.equal(nextStep('site', 'http'), 'dns');
  assert.equal(nextStep('site', 'ping'), null);
  assert.equal(nextStep('site', 'whois'), null);
  assert.ok(isGuide('moved') && !isGuide('toString') && !isGuide(null));
  assert.equal(stepHref('ja', 'site', 'http', 'a.example'), '/ja/lookup/http?q=a.example&guide=site');
});

test('web failures point to the relevant check without treating an HTTP error as a network outage', () => {
  assert.equal(webAction({ error: 'dns_failed' }), 'dns');
  assert.equal(webAction({ error: 'certificate_invalid' }), 'ssl');
  assert.equal(webAction({ error: 'connect_failed' }), 'ping');
  assert.equal(webAction({ error: 'blocked_address' }), null);
  assert.equal(webAction({ status: 302, redirected: true }), 'redirect');
  assert.equal(webAction({ status: 429, challenged: true }), 'challenge');
  assert.equal(webAction({ status: 404 }), 'request');
  assert.equal(webAction({ status: 503 }), 'server');
  assert.equal(webAction({ status: 200 }), null);
  assert.equal(detailFor('mxIpv6', 'mail'), 'ipv6');
  assert.equal(detailFor('certDays', 'web'), 'ssl');
  assert.equal(detailFor('dmarc', 'mail'), 'mail');
});

test('select an address before opening a domain in BGP', () => {
  assert.equal(stepHref('ja', 'owner', 'bgp', 'a.example'), '/ja/lookup/ipinfo?q=a.example&guide=owner');
  assert.equal(stepHref('en', 'owner', 'bgp', '2001:db8::1'), '/en/lookup/bgp?q=2001%3Adb8%3A%3A1&guide=owner');
});

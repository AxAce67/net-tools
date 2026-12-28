import assert from 'node:assert/strict';
import { test } from 'node:test';
import { en } from '../../i18n/en.ts';
import { ja } from '../../i18n/ja.ts';
import { GUIDE_IDS, GUIDES, isGuide, nextStep, stepHref } from './guides.ts';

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

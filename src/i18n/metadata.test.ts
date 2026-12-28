import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageMetadata } from './metadata.ts';

test('each page names itself, and its own other language, not the top page', () => {
  const { alternates } = pageMetadata('ja', '/lookup/ssl', 'SSL', 'desc');
  assert.equal(alternates?.canonical, '/ja/lookup/ssl');
  assert.deepEqual(alternates?.languages, { ja: '/ja/lookup/ssl', en: '/en/lookup/ssl', 'x-default': '/en/lookup/ssl' });
});

test('the site name follows every title except the top page’s own', () => {
  assert.equal(pageMetadata('en', '/lookup/ssl', 'SSL/TLS', 'desc').title, 'SSL/TLS — net.aki.sh');
  assert.equal(pageMetadata('en', '', 'net.aki.sh — network tools', 'desc').title, 'net.aki.sh — network tools');
});

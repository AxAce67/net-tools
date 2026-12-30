import test from 'node:test';
import assert from 'node:assert/strict';
import { seal, unseal, destination, payload } from './notifications.ts';
test('webhooks are restricted to HTTPS and Discord has a fixed origin', () => {
  for (const value of ['http://test.example/', 'https://a:b@test.example/', 'https://test.example:8000', 'https://localhost'])
    assert.throws(() => destination(value, 'webhook'));
  assert.throws(() => destination('https://discord.com.example/api/webhooks/1234/abcd', 'discord'));
  const url = 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz';
  assert.equal(destination(url, 'discord').search, '?wait=true');
  const encrypted = seal(url, 'one', 'secret');
  assert.equal(unseal(encrypted, 'one', 'secret'), url);
  assert.throws(() => unseal(encrypted, 'two', 'secret'));
});
test('Discord suppresses mentions and generic payload is structured', () => {
  const e = { id: '42', event: 'dns', host: 'example.org', detail: '@everyone', time: '2026-01-01' };
  assert.deepEqual(payload('webhook', e), e);
  assert.match(JSON.stringify(payload('discord', e)), /"allowed_mentions":{"parse":\[\]}/);
});

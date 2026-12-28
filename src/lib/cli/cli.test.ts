import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curlFor, parseCall } from './commands.ts';
import { clean, print, widthOf } from './print.ts';

test('paths that are commands', () => {
  assert.deepEqual(parseCall('/dns/github.com'), { command: 'dns', target: 'github.com', locale: null });
  assert.deepEqual(parseCall('/ja/subnet/10.0.0.0/22'), { command: 'subnet', target: '10.0.0.0/22', locale: 'ja' });
  assert.deepEqual(parseCall('/http/https:/a.example/x'), { command: 'http', target: 'https://a.example/x', locale: null });
  assert.equal(parseCall('/github.com')?.command, 'check');
  assert.equal(parseCall('/1.1.1.1')?.command, 'ipinfo');
  assert.equal(parseCall('/2606:4700::1111')?.command, 'ipinfo');
  assert.equal(parseCall('/AS13335')?.command, 'bgp');
  assert.equal(parseCall('/ja/help')?.command, 'help');
});

test('pages and scanners are not commands', () => {
  for (const path of ['/', '/ja', '/ja/dns', '/ja/subnet', '/ja/lookup/dns', '/en/me/port', '/wp-login.php', '/.env', '/.git/config', '/%zz', '/a.example/b']) assert.equal(parseCall(path), null, path);
});

test('the copied command cannot run anything else', () => {
  assert.equal(curlFor('dns', 'github.com', 'en'), 'curl net.aki.sh/dns/github.com');
  assert.equal(curlFor('ping', '2606:4700::1111', 'ja', { family: '6' }), "curl 'net.aki.sh/ja/ping/2606:4700::1111?family=6'");
  assert.equal(curlFor('http', 'https://a.example/', 'en'), "curl 'net.aki.sh/http?q=https%3A%2F%2Fa.example%2F'");
  assert.doesNotMatch(curlFor('dns', "';$(id)`x`&|\n#", 'en').slice(5), /[';$()`&|\s#]/);
});

test('foreign text cannot steer the terminal', () => {
  assert.equal(clean('a\x1b[31mb\u202ec\n'), 'a [31mb c ');
});

test('layout', () => {
  assert.equal(widthOf('日本 a'), 6);
  const text = print({ tone: 'good', headline: 'OK', blocks: [{ lines: [{ ok: true, label: '場所', value: ['x', 'y'] }, { label: 'long', value: 'z' }] }, { rows: [] }] }, { colour: false, title: 'T', link: 'L' });
  assert.equal(text, '\nT\n\n✓ OK\n\n  ✓ 場所  x\n          y\n    long  z\n\nL\n');
});

test('/rdap/… is the WHOIS tool, which asks both', () => {
  assert.deepEqual(parseCall('/rdap/web.app'), { command: 'whois', target: 'web.app', locale: null });
});

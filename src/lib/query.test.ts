import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kindOf } from './query.ts';

test('what was typed', () => {
  const cases: Record<string, ReturnType<typeof kindOf>> = {
    'github.com': 'domain',
    ' GitHub.com ': 'domain',
    '日本語.jp': 'domain',
    'xn--wgv71a.xn--q9jyb4c': 'domain',
    '1.1.1.1': 'ip',
    '2606:4700::1111': 'ip',
    AS13335: 'asn',
    as2516: 'asn',
    '10.0.0.0/22': 'cidr',
    '2001:db8::/32': 'cidr',
    'https://github.com/login': 'url',
    'github.com/login': 'url',
    'https://1.1.1.1/': 'url',
    github: null,
    '1.2': null,
    'two words': null,
    '': null,
  };
  for (const [input, kind] of Object.entries(cases)) assert.equal(kindOf(input), kind, input);
});

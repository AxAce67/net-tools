import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOOL_GROUPS, TOOLS, toolsFor } from './tools.ts';

test('the best tool comes first, and only fitting ones follow', () => {
  assert.equal(toolsFor('github.com')[0], 'check');
  assert.equal(toolsFor('1.1.1.1')[0], 'ipinfo');
  assert.ok(!toolsFor('1.1.1.1').includes('mail'));
  assert.deepEqual(toolsFor('AS13335'), ['bgp', 'whois']);
  assert.equal(toolsFor('https://github.com/login')[0], 'http');
  assert.ok(!toolsFor('https://[2606:4700::1111]/').includes('check'));
  assert.deepEqual(toolsFor('10.0.0.0/8'), []);
  assert.deepEqual(toolsFor('nonsense'), []);
});

test('every tool is in exactly one group', () => {
  const grouped = TOOL_GROUPS.flatMap((g) => g.tools).filter((x) => x !== 'mailheader' && x !== 'subnet' && x !== 'transfer');
  assert.deepEqual([...grouped].sort(), [...TOOLS].sort());
});

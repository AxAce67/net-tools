import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerGroups, pathChanges, recordValue } from './comparisons.ts';

test('DNS comparisons ignore order, missing probes and IPv6 spelling, but preserve TXT case', () => {
  const a = { name: 'one', a: ['1.1.1.1', '8.8.8.8'], aaaa: ['2001:db8::1'] };
  const b = { name: 'two', a: a.a.slice().reverse(), aaaa: ['2001:db8:0::1'] };
  assert.deepEqual(answerGroups([a, b, { ...a, a: [], error: 'timeout' }]), []);
  assert.equal(answerGroups([a, { ...b, a: [] }])[0].type, 'A');
  assert.equal(recordValue('MX', '10  Mail.Example.'), '10 mail.example');
  assert.equal(recordValue('TXT', 'AbC'), 'AbC');
  assert.equal(recordValue('AAAA', '1.1.1.1'), null);
});
test('AS path changes ignore rank and retain prepends', () => {
  assert.deepEqual(pathChanges([{ path: [2, 2, 3] }, { path: [4] }], [{ path: [4] }, { path: [2, 3] }]), {
    added: ['2 → 2 → 3'],
    removed: ['2 → 3'],
  });
});

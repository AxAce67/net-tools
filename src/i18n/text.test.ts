import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fill, listText, withNote } from './text.ts';

test('placeholders are filled; unknown ones become empty', () => {
  assert.equal(fill('{shown} of {total}{x}', { shown: 0, total: 5 }), '0 of 5');
});

test('notes and lists use the punctuation of the language', () => {
  assert.equal(withNote('ja', 'KDDI', 'AS2516'), 'KDDI（AS2516）');
  assert.equal(withNote('en', 'KDDI', 'AS2516'), 'KDDI (AS2516)');
  assert.equal(withNote('en', 'KDDI', null), 'KDDI');
  assert.equal(listText('ja', ['a', 'b']), 'a、b');
  assert.equal(listText('en', ['a', 'b']), 'a, b');
});

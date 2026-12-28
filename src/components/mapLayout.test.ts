import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centreLongitude, placeLabels } from './mapLayout.ts';

test('a route across the Pacific is centred on the Pacific, not split at the edges', () => {
  const centre = centreLongitude([135, -112], [[135, -112]]);
  assert.ok(centre > 135 || centre < -112, `centre ${centre}`);
});

test('without points the map is centred on Greenwich', () => {
  assert.equal(centreLongitude([], []), 0);
});

test('labels stay inside the map and off each other', () => {
  const labels = placeLabels([{ x: 955, y: 100, label: 'Osaka' }, { x: 300, y: 100, label: 'A' }, { x: 306, y: 100, label: 'B' }], [], 960, 420);
  assert.equal(labels.length, 3);
  assert.notEqual(labels[0].anchor, 'start'); // no room to the right
  const [, a, b] = labels;
  assert.ok(a.x !== b.x || a.y !== b.y);
});

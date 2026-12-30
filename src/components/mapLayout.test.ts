import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centreLongitude, greatCircle, mapGeometry } from './mapLayout.ts';

test('a route across the Pacific is centred on the Pacific, not split at the edges', () => {
  const centre = centreLongitude([135, -112], [[135, -112]]);
  assert.ok(centre > 135 || centre < -112, `centre ${centre}`);
});

test('without points the map is centred on Greenwich', () => {
  assert.equal(centreLongitude([], []), 0);
});

test('the shortest way from Osaka to Phoenix runs on over the Pacific, past 180°', () => {
  const way = greatCircle([135.5, 34.7], [-112.1, 33.4]);
  assert.ok(way.every(([lon], i) => i === 0 || lon > way[i - 1][0]));
  assert.ok(Math.abs(way.at(-1)![0] - 247.9) < 0.01 && Math.abs(way.at(-1)![1] - 33.4) < 0.01);
  assert.ok(Math.max(...way.map(([, lat]) => lat)) > 45); // it bends north
});

test('points and the lines to them end up on the same side of the world', () => {
  const { features, bounds } = mapGeometry([{ lon: 135.5, lat: 34.7 }, { lon: -112.1, lat: 33.4, kind: 'site' }], [{ points: [[135.5, 34.7], [-112.1, 33.4]] }]);
  const [line, from, to] = features.map((f) => (f.geometry as unknown as { coordinates: unknown }).coordinates) as unknown as [[number, number][], [number, number], [number, number]];
  assert.ok(Math.abs(line[0][0] - from[0]) < 0.01);
  assert.ok(Math.abs(line.at(-1)![0] - to[0]) < 0.01);
  assert.ok(bounds![1][0] - bounds![0][0] < 180);
});

test('a lone point shows its surroundings, and its circle of doubt only when that says something', () => {
  const near = mapGeometry([{ lon: 139.6, lat: 35.4, radius: 10 }], []);
  assert.equal(near.features.length, 2);
  assert.ok(near.bounds![1][1] - near.bounds![0][1] > 1.5);
  const country = mapGeometry([{ lon: 139.6, lat: 35.4, radius: 1000 }], []);
  assert.equal(country.features.length, 1);
  assert.ok(country.bounds![1][1] - country.bounds![0][1] > 15);
  assert.equal(mapGeometry([], []).bounds, null);
});

test('the eastern site label faces inward on a Pacific-centred map', () => {
  const { features } = mapGeometry([
    { lon: 135.5, lat: 34.7, kind: 'site', label: '大阪' },
    { lon: -112.1, lat: 33.4, kind: 'site', label: 'フェニックス' },
    { lon: 103.85, lat: 1.29, kind: 'site', label: 'シンガポール' },
  ], []);
  assert.equal(features[1].properties?.side, 'left');
  assert.equal(features[2].properties?.side, 'right');
});

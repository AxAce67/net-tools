import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PingData, RouteData } from './server/measure.ts';
import { distanceKm, plausible, routeMap } from './routeMap.ts';

const at = (lat: number, lon: number) => ({ city: null, region: null, cityJa: null, regionJa: null, lat, lon, radius: null, timeZone: null });
const TOKYO = at(35.68, 139.69);
const LONDON = at(51.5, -0.12);
const ping = (location: ReturnType<typeof at> | null, jp: number, us: number, sg: number): PingData['results'] =>
  ([['jp', jp], ['us', us], ['sg', sg]] as const).map(([region, ms]) => ({ region, times: [ms], location }));
const hub = (location: ReturnType<typeof at> | null, avg: number, loss = 0) => ({ hop: 1, host: null, loss, avg, best: avg, worst: avg, location });

test('distance and what a round trip allows', () => {
  assert.ok(Math.abs(distanceKm(TOKYO, LONDON) - 9560) < 50);
  assert.ok(plausible(900, 5));
  assert.ok(!plausible(9000, 5));
  assert.ok(!plausible(0, null));
});

test('a target every region can plausibly reach is drawn with dashed lines', () => {
  const map = routeMap(ping(TOKYO, 9, 120, 70), null);
  assert.equal(map.target, TOKYO);
  assert.equal(map.lines.length, 3);
  assert.ok(map.lines.every((l) => l.dashed));
  assert.equal(map.dropped, false);
});

test('an anycast target (fast from everywhere) is left off', () => {
  const map = routeMap(ping(TOKYO, 2, 2, 2), null);
  assert.deepEqual([map.target, map.lines.length, map.dropped], [null, 0, true]);
});

test('the traced route skips silent, unknown and impossible routers', () => {
  const route: RouteData['results'] = [{ region: 'jp', location: TOKYO, hubs: [hub(null, 1), hub(TOKYO, 8), hub(LONDON, 9), hub(TOKYO, 9, 100)] }];
  const map = routeMap(ping(TOKYO, 9, 120, 70), route);
  assert.equal(map.hops.length, 1);
  assert.deepEqual(map.lines.map((l) => l.points.length), [2]);
  assert.equal(map.dropped, true);
});

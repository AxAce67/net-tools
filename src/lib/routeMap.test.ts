import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PingData, RouteData } from './server/measure.ts';
import { distanceKm } from './distance.ts';
import { isAnycast, placeFits, plausible, routeMap } from './routeMap.ts';

const at = (lat: number, lon: number) => ({ city: null, region: null, cityJa: null, regionJa: null, lat, lon, radius: 20, sure: true, otherCountry: null, timeZone: null });
const TOKYO = at(35.68, 139.69);
const LONDON = at(51.5, -0.12);
const ping = (location: ReturnType<typeof at> | null, jp: number, us: number, sg: number): PingData['results'] =>
  ([['jp', jp], ['us', us], ['sg', sg]] as const).map(([region, ms]) => ({ region, times: [ms], location }));
const hub = (location: ReturnType<typeof at> | null, avg: number, loss = 0) => ({ hop: 1, host: null, asn: null, loss, avg, best: avg, worst: avg, location });

test('distance and what a round trip allows', () => {
  assert.ok(Math.abs(distanceKm(TOKYO, LONDON) - 9560) < 50);
  assert.ok(plausible(900, 5));
  assert.ok(!plausible(9000, 5));
  assert.ok(!plausible(0, null));
});

test('a target every region can plausibly reach is drawn with dashed lines', () => {
  const map = routeMap(ping(TOKYO, 9, 120, 70), null);
  assert.deepEqual(map.targets, [TOKYO]);
  assert.equal(map.lines.length, 3);
  assert.ok(map.lines.every((l) => l.dashed));
  assert.equal(map.dropped, false);
});

test('an anycast target (fast from everywhere) is left off', () => {
  const map = routeMap(ping(TOKYO, 2, 2, 2), null);
  assert.deepEqual([map.targets.length, map.lines.length, map.dropped], [0, 0, true]);
});

test('the traced route skips silent, unknown and impossible routers', () => {
  const route: RouteData['results'] = [{ region: 'jp', location: TOKYO, hubs: [hub(null, 1), hub(TOKYO, 8), hub(LONDON, 9), hub(TOKYO, 9, 100)] }];
  const map = routeMap(ping(TOKYO, 9, 120, 70), route);
  assert.equal(map.hops.length, 1);
  assert.deepEqual(map.lines.map((l) => l.points.length), [2]);
  assert.equal(map.dropped, true);
});

test('each region is drawn to the machine it measured', () => {
  const [jp, us, sg] = ping(TOKYO, 8, 65, 2);
  const SINGAPORE = at(1.29, 103.85);
  const map = routeMap([{ ...jp, address: 'a' }, { ...us, address: 'b', location: null }, { ...sg, address: 'c', location: SINGAPORE }], null);
  assert.deepEqual(map.targets, [TOKYO, SINGAPORE]);
  assert.equal(map.lines.length, 2);
  assert.equal(map.dropped, false);
});

test('anycast is told from the times alone', () => {
  assert.equal(isAnycast(ping(null, 1.3, 12, 1.2)), true); // 1.1.1.1
  assert.equal(isAnycast(ping(null, 9, 120, 70)), false); // one machine in Tokyo
  assert.equal(placeFits(LONDON, ping(LONDON, 9, 120, 70)), false);
  assert.equal(placeFits(TOKYO, ping(TOKYO, 9, 120, 70)), true);
});

test('a single site keeps cross-site evidence for anycast and labels only its own hops', () => {
  const replies = ping(TOKYO, 2, 2, 2);
  const trace: RouteData['results'] = [
    { region: 'jp', location: TOKYO, hubs: [hub(TOKYO, 8)] },
    { region: 'us', location: LONDON, hubs: [hub(LONDON, 180)] },
  ];
  const focus = routeMap(replies, trace, 'jp');
  assert.equal(focus.targets.length, 0);
  assert.equal(focus.lines.length, 1);
  assert.deepEqual(focus.hops.map((h) => h.label), ['#1']);
  assert.ok(routeMap(replies, trace).hops.every((h) => !h.label));
  assert.equal(routeMap(ping(TOKYO, 9, 120, 70), null, 'us').lines.length, 1);
});

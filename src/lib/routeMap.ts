import { AGENTS } from './agents.ts';
import type { PingData, RouteData } from './server/measure.ts';

// What the ping map can honestly draw. IP databases often place routers (and
// anycast addresses such as 1.1.1.1) far from where they answer, and those
// would draw lines across the world, so a place that is too far away for the
// measured time is left off.

type LonLat = [number, number];
type Place = { lat: number; lon: number };

/** Great-circle distance in km. */
export function distanceKm(a: Place, b: Place) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Could a reply in `ms` (round trip) have come from `km` away? Light in fibre
 * covers about 100 km per millisecond of round trip; 500 km of slack allows
 * for the database placing an address in the wrong town.
 */
export function plausible(km: number, ms: number | null) {
  return ms !== null && km <= ms * 100 + 500;
}

export function average(times: number[] = []) {
  return times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
}

/**
 * The target's place (null when unknown or implausible), the routers to mark,
 * the lines to draw (straight and dashed until the route is traced) and
 * whether anything was left off.
 */
export function routeMap(ping: PingData['results'], route: RouteData['results'] | null) {
  const place = ping.find((r) => r.location)?.location ?? null;
  const timeFrom = (region: string) => average(ping.find((r) => r.region === region)?.times);
  // Some region got a reply too fast for the database's place: the address
  // answers from several places (anycast) or the place is simply wrong.
  const fits = !!place && AGENTS.every((agent) => timeFrom(agent.region) === null || plausible(distanceKm(agent, place), timeFrom(agent.region)));
  const target = fits ? place : null;
  let dropped = !!place && !fits;

  if (!route) {
    const lines = target ? AGENTS.map((agent) => ({ points: [[agent.lon, agent.lat], [target.lon, target.lat]] as LonLat[], dashed: true })) : [];
    return { target, hops: [] as Place[], lines, dropped };
  }

  const hops: Place[] = [];
  const lines = AGENTS.flatMap((agent) => {
    const path: LonLat[] = [[agent.lon, agent.lat]];
    // The reply from the target came back in `total` ms, so a router on the
    // way can't be further off than that time allows (agent → router → target).
    const total = timeFrom(agent.region);
    for (const { location, loss, avg } of route.find((r) => r.region === agent.region)?.hubs ?? []) {
      if (!location || loss === 100) continue;
      const out = distanceKm(agent, location);
      const detour = target && total !== null && !plausible(out + distanceKm(location, target), total);
      if (!plausible(out, avg) || detour) {
        dropped = true;
        continue;
      }
      hops.push({ lat: location.lat, lon: location.lon });
      const [lon, lat] = path[path.length - 1];
      if (Math.abs(lon - location.lon) > 0.01 || Math.abs(lat - location.lat) > 0.01) path.push([location.lon, location.lat]);
    }
    return path.length > 1 ? [{ points: path, dashed: false }] : [];
  });
  return { target, hops, lines, dropped };
}

import { AGENTS, type Region } from './agents.ts';
import { distanceKm } from './distance.ts';
import type { PingData, RouteData } from './server/measure.ts';

// What the ping map can honestly draw. IP databases often place routers (and
// anycast addresses such as 1.1.1.1) far from where they answer, and those
// would draw lines across the world, so a place that is too far away for the
// measured time is left off.

type LonLat = [number, number];
type Place = { lat: number; lon: number };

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

/** Did two regions get replies too fast for one machine to have sent both? Then many places answer for this address (anycast). */
export function isAnycast(ping: PingData['results']): boolean {
  const timed = AGENTS.flatMap((agent) => {
    const ms = average(ping.find((r) => r.region === agent.region)?.times);
    return ms === null ? [] : [{ agent, ms }];
  });
  // agent A - machine - agent B is at least as long as A - B; light sets the limit, so no slack here.
  return timed.some((a, i) => timed.slice(i + 1).some((b) => distanceKm(a.agent, b.agent) > (a.ms + b.ms) * 100));
}

/** Could the replies have come from this place? */
export function placeFits(place: Place, ping: PingData['results']): boolean {
  return ping.every((r) => {
    const ms = average(r.times);
    return ms === null || plausible(distanceKm(AGENTS.find((a) => a.region === r.region)!, place), ms);
  });
}

/**
 * Where the measured machines are (none when unknown or implausible), the
 * routers to mark, the lines to draw (straight and dashed until the route is
 * traced) and whether anything was left off. Large sites give each region
 * another address, so each region has its own target.
 */
export function routeMap(ping: PingData['results'], route: RouteData['results'] | null, region?: Region) {
  const sites = AGENTS.filter((a) => !region || a.region === region);
  const timeFrom = (region: string) => average(ping.find((r) => r.region === region)?.times);
  let dropped = false;
  const targetOf = new Map<string, Place>();
  for (const address of new Set(ping.map((r) => r.address))) {
    const same = ping.filter((r) => r.address === address);
    if (region && !same.some((r) => r.region === region)) continue;
    const place = same.find((r) => r.location)?.location;
    if (!place) continue;
    if (placeFits(place, same)) {
      for (const r of same) if (!region || r.region === region) targetOf.set(r.region, place);
    } else dropped = true;
  }
  const targets = [...new Set(targetOf.values())];

  if (!route) {
    const lines = sites.flatMap((agent) => {
      const target = targetOf.get(agent.region);
      return target ? [{ points: [[agent.lon, agent.lat], [target.lon, target.lat]] as LonLat[], dashed: true }] : [];
    });
    return { targets, hops: [] as (Place & { label?: string })[], lines, dropped };
  }

  const hops: (Place & { label?: string })[] = [];
  const lines = sites.flatMap((agent) => {
    const path: LonLat[] = [[agent.lon, agent.lat]];
    // The reply from the target came back in `total` ms, so a router on the
    // way can't be further off than that time allows (agent → router → target).
    const total = timeFrom(agent.region);
    const target = targetOf.get(agent.region);
    for (const { location, loss, avg, hop } of route.find((r) => r.region === agent.region)?.hubs ?? []) {
      if (!location || loss === 100) continue;
      const out = distanceKm(agent, location);
      const detour = target && total !== null && !plausible(out + distanceKm(location, target), total);
      if (!plausible(out, avg) || detour) {
        dropped = true;
        continue;
      }
      hops.push({ lat: location.lat, lon: location.lon, label: region ? '#' + hop : undefined });
      const [lon, lat] = path[path.length - 1];
      if (Math.abs(lon - location.lon) > 0.01 || Math.abs(lat - location.lat) > 0.01) path.push([location.lon, location.lat]);
    }
    return path.length > 1 ? [{ points: path, dashed: false }] : [];
  });
  return { targets, hops, lines, dropped };
}

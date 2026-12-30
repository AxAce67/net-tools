import type { Feature } from 'geojson';

// What the page gives WorldMap, turned into shapes on a flat map: which side
// of the world to show, lines along the shortest way, and what must be in view.
// Plain arithmetic, no drawing.

export type MapPoint = { lat: number; lon: number; label?: string; kind?: 'main' | 'site' | 'hop'; /** km it may be off; drawn as a circle */ radius?: number | null };
export type MapLine = { points: [number, number][]; dashed?: boolean }; // [lon, lat] pairs
export type Bounds = [[number, number], [number, number]]; // south-west, north-east

const RAD = Math.PI / 180;
const KM_PER_DEGREE = 111.2;
const norm = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;

// The longitude to put in the middle. The map's edge (opposite the middle)
// goes where it cuts the fewest lines, and among those, furthest from any
// point, so routes across the Pacific are not split between both edges.
export function centreLongitude(longitudes: number[], segments: [number, number][]): number {
  if (longitudes.length === 0) return 0;
  const gap = (a: number, b: number) => Math.abs(norm(a - b));
  // Does the shorter way from a to b pass over longitude x?
  const crosses = (a: number, b: number, x: number) => {
    const span = norm(b - a);
    const to = norm(x - a);
    return span >= 0 ? to > 0 && to < span : to < 0 && to > span;
  };
  let best = { edge: 180, cuts: Infinity, room: -1 };
  for (let edge = -180; edge < 180; edge += 1) {
    const cuts = segments.filter(([a, b]) => crosses(a, b, edge)).length;
    const room = Math.min(...longitudes.map((x) => gap(x, edge)));
    if (cuts < best.cuts || (cuts === best.cuts && room > best.room)) best = { edge, cuts, room };
  }
  return norm(best.edge + 180);
}

/** The shortest way over the globe from a to b, in short steps; longitudes run on past ±180 instead of jumping. */
export function greatCircle(a: [number, number], b: [number, number]): [number, number][] {
  const vector = ([lon, lat]: [number, number]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const [p, q] = [vector(a), vector(b)];
  const angle = Math.acos(Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  if (angle < 1e-6 || Math.PI - angle < 1e-6) return [a, [a[0] + norm(b[0] - a[0]), b[1]]];
  const steps = Math.max(1, Math.ceil(angle / RAD / 2));
  const way: [number, number][] = [a];
  for (let i = 1; i <= steps; i++) {
    const [f, g] = [Math.sin((1 - i / steps) * angle) / Math.sin(angle), Math.sin((i / steps) * angle) / Math.sin(angle)];
    const [x, y, z] = [0, 1, 2].map((k) => f * p[k] + g * q[k]);
    const before = way[way.length - 1][0];
    way.push([before + norm(Math.atan2(y, x) / RAD - before), Math.asin(Math.min(1, Math.max(-1, z))) / RAD]);
  }
  return way;
}

/** A circle of `km` around a point. */
function circle([lon, lat]: [number, number], km: number): [number, number][] {
  const r = km / KM_PER_DEGREE;
  const wide = r / Math.max(0.05, Math.cos(lat * RAD));
  return Array.from({ length: 65 }, (_, i) => [lon + wide * Math.cos((i / 32) * Math.PI), Math.max(-85, Math.min(85, lat + r * Math.sin((i / 32) * Math.PI)))]);
}

/** Everything to draw, as GeoJSON, and the part of the world that must be visible (null: all of it). */
export function mapGeometry(points: MapPoint[], lines: MapLine[]): { features: Feature[]; bounds: Bounds | null } {
  const centre = centreLongitude(
    [...points.map((p) => p.lon), ...lines.flatMap((l) => l.points.map((c) => c[0]))],
    lines.flatMap((l) => l.points.slice(1).map((c, i): [number, number] => [l.points[i][0], c[0]])),
  );
  const near = (lon: number) => centre + norm(lon - centre);
  const features: Feature[] = [];
  const inView: [number, number][] = [];

  for (const { points: stops, dashed } of lines) {
    if (stops.length < 2) continue;
    let way: [number, number][] = [[near(stops[0][0]), stops[0][1]]];
    for (const stop of stops.slice(1)) way = [...way.slice(0, -1), ...greatCircle(way[way.length - 1], stop)];
    inView.push(...way);
    features.push({ type: 'Feature', properties: { shape: 'line', dashed: Boolean(dashed) }, geometry: { type: 'LineString', coordinates: way } });
  }

  // Of two labelled points close together, the western one is labelled on its left.
  const labelled = points.filter((p) => p.label);
  const span = Math.max(1, ...labelled.map((p) => Math.abs(near(p.lon) - near(labelled[0].lon))));
  const crowded = (p: MapPoint) => labelled.some((q) => q !== p && near(q.lon) > near(p.lon) && near(q.lon) - near(p.lon) < span / 6);

  // At world scale a long city name can extend past the right edge on phones.
  const sites = points.filter((p) => p.kind === 'site');
  const east = sites.length > 1 ? Math.max(...sites.map((p) => near(p.lon))) : null;
  for (const point of points) {
    const { lon, lat, label, kind = 'main', radius } = point;
    const at: [number, number] = [near(lon), lat];
    inView.push(at);
    // Beyond 300 km only the country is known; a circle that size would say nothing.
    if (kind === 'main' && radius && radius <= 300) {
      const area = circle(at, radius);
      if (points.length === 1) inView.push(...area);
      features.push({ type: 'Feature', properties: { shape: 'area' }, geometry: { type: 'Polygon', coordinates: [area] } });
    }
    features.push({ type: 'Feature', properties: { shape: 'point', kind, label: label ?? '', side: (kind === 'site' && at[0] === east) || crowded(point) ? 'left' : 'right' }, geometry: { type: 'Point', coordinates: at } });
  }

  if (!inView.length) return { features, bounds: null };
  // A lone point gets its surroundings, more of them when it is only roughly known.
  if (points.length === 1 && inView.length === 1) inView.push(...circle(inView[0], (points[0].radius ?? 0) > 300 ? 900 : 100));
  if (points.length === 1) inView.push(...circle([near(points[0].lon), points[0].lat], 100));
  const [lons, lats] = [inView.map((c) => c[0]), inView.map((c) => c[1])];
  return { features, bounds: [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]] };
}

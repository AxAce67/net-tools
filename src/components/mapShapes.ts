import { geoArea, type GeoPermissibleObjects } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology } from 'topojson-specification';

// Land and border outlines for WorldMap, in three levels of detail
// (Natural Earth via world-atlas, copied to /geo by `npm run geo`).

export type Detail = '110m' | '50m' | '10m';
export type Shapes = { land: GeoPermissibleObjects; borders: GeoPermissibleObjects };

// A polygon covering more than half the globe is wound the wrong way (a few
// tiny Maldives islands in the 10m file are); drawn as-is it would fill the
// whole map. Each such polygon is reversed.
type Shape = { type: string; geometry: { type: string; coordinates: number[][][] | number[][][][] } | null };
function fixPolygon(rings: number[][][]): number[][][] {
  return geoArea({ type: 'Polygon', coordinates: rings } as never) > 2 * Math.PI ? rings.map((ring) => [...ring].reverse()) : rings;
}
function rewind(shape: Shape): Shape {
  if (!shape.geometry) return shape;
  const { type, coordinates } = shape.geometry;
  if (type === 'Polygon') return { ...shape, geometry: { type, coordinates: fixPolygon(coordinates as number[][][]) } };
  if (type === 'MultiPolygon') return { ...shape, geometry: { type, coordinates: (coordinates as number[][][][]).map(fixPolygon) } };
  return shape;
}

async function fetchShapes(detail: Detail): Promise<Shapes> {
  const response = await fetch(`/geo/countries-${detail}.json`);
  if (!response.ok) throw new Error(`http_${response.status}`);
  const topo = (await response.json()) as Topology;
  const countries = topo.objects.countries as Parameters<typeof feature>[1];
  return {
    land: {
      type: 'FeatureCollection',
      features: (feature(topo, countries) as unknown as { features: Shape[] }).features.map(rewind),
    } as unknown as GeoPermissibleObjects,
    borders: mesh(topo, countries as never, (a, b) => a !== b) as unknown as GeoPermissibleObjects,
  };
}

const cache = new Map<Detail, Promise<Shapes | null>>();

/** The outlines, fetched once per page visit; null when they cannot be loaded (the next call tries again). */
export function loadShapes(detail: Detail): Promise<Shapes | null> {
  let shapes = cache.get(detail);
  if (!shapes) {
    shapes = fetchShapes(detail).catch(() => {
      cache.delete(detail);
      return null;
    });
    cache.set(detail, shapes);
  }
  return shapes;
}

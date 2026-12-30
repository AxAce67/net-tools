import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { Feature } from 'geojson';
import type { Locale } from '@/i18n/locales';

// How the map looks: soft water and land, thin borders, names in the page's
// language, and on top of it the page's own points and lines in the site's
// blue. The layers of the map file are Protomaps' (docs.protomaps.com/basemaps).

const LIGHT = {
  water: '#b5dbf5', land: '#f5f6f3', forest: '#d2ebd4', grass: '#e2f1de', barren: '#f3ecdd', ice: '#ffffff', town: '#e8eaee',
  country: '#8d96a8', region: '#cdd3dc', road: '#f3d59a', name: '#3c4454', faint: '#6d7687', sea: '#4f86ad', halo: '#ffffff',
  accent: '#2459d6', dot: '#ffffff', casing: '#ffffff',
};
const DARK: typeof LIGHT = {
  water: '#12263a', land: '#252a33', forest: '#22342c', grass: '#26332d', barren: '#2c2d2e', ice: '#3d4654', town: '#2f3540',
  country: '#76819a', region: '#414957', road: '#51493a', name: '#d2d8e4', faint: '#98a1b3', sea: '#6f9cc0', halo: '#1a1e26',
  accent: '#a5c0ff', dot: '#10192c', casing: '#1a1e26',
};

// Where a label may go, as [its edge at the point, offset in letter heights].
const RIGHT = ['left', [1, 0]] as const;
const LEFT = ['right', [-1, 0]] as const;
const ABOVE = ['bottom', [0, -0.9], 'top', [0, 0.9]] as const;

const FONT = ['Hiragino Sans', 'Noto Sans JP', 'Roboto', 'Segoe UI', 'Helvetica Neue', 'Arial'];
const is = (key: string, ...values: string[]): FilterSpecification => ['in', ['get', key], ['literal', values]];
const byZoom = (...stops: number[]): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as ExpressionSpecification;

export function mapStyle(dark: boolean, locale: Locale, tiles: string, features: Feature[]): StyleSpecification {
  const c = dark ? DARK : LIGHT;
  const name: ExpressionSpecification = ['coalesce', ['get', `name:${locale}`], ['get', 'name:en'], ['get', 'name']];
  const text = { 'text-font': FONT, 'text-field': name, 'text-max-width': 7 };
  const halo = { 'text-halo-color': c.halo, 'text-halo-width': 1.4 };
  const shape = (value: string): FilterSpecification => ['==', ['get', 'shape'], value];
  const line = (dashed: boolean): FilterSpecification => ['all', shape('line'), ['==', ['get', 'dashed'], dashed]] as FilterSpecification;
  const base = { source: 'world' };

  const world: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': c.water } },
    { id: 'earth', type: 'fill', ...base, 'source-layer': 'earth', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': c.land } },
    {
      id: 'landcover', type: 'fill', ...base, 'source-layer': 'landcover',
      paint: { 'fill-color': ['match', ['get', 'kind'], 'forest', c.forest, ['grassland', 'farmland', 'scrub'], c.grass, 'barren', c.barren, 'glacier', c.ice, 'urban_area', c.town, c.land], 'fill-opacity': 0.8 },
    },
    { id: 'water', type: 'fill', ...base, 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': c.water } },
    { id: 'rivers', type: 'line', ...base, 'source-layer': 'water', minzoom: 5, filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': c.water, 'line-width': byZoom(5, 0.5, 9, 2) } },
    { id: 'roads', type: 'line', ...base, 'source-layer': 'roads', minzoom: 5.5, filter: is('kind', 'highway'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.road, 'line-width': byZoom(5.5, 0.6, 9, 2.5) } },
    { id: 'regions', type: 'line', ...base, 'source-layer': 'boundaries', minzoom: 4, filter: is('kind', 'region'), paint: { 'line-color': c.region, 'line-width': 0.8 } },
    { id: 'countries', type: 'line', ...base, 'source-layer': 'boundaries', filter: is('kind', 'country'), layout: { 'line-join': 'round' }, paint: { 'line-color': c.country, 'line-width': byZoom(0, 0.4, 6, 1.4) } },
    {
      id: 'sea-names', type: 'symbol', ...base, 'source-layer': 'water', filter: is('kind', 'ocean', 'sea'),
      layout: { ...text, 'text-size': byZoom(1, 11, 6, 14), 'text-letter-spacing': 0.1 }, paint: { 'text-color': c.sea },
    },
    {
      id: 'towns', type: 'symbol', ...base, 'source-layer': 'places', minzoom: 4, filter: is('kind', 'locality'),
      layout: { ...text, 'text-size': ['interpolate', ['linear'], ['coalesce', ['get', 'population_rank'], 0], 6, 11, 13, 14], 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'population_rank'], 0]], 'text-padding': 8 },
      paint: { ...halo, 'text-color': c.name },
    },
    {
      id: 'region-names', type: 'symbol', ...base, 'source-layer': 'places', minzoom: 5, filter: is('kind', 'region'),
      layout: { ...text, 'text-size': 11, 'text-letter-spacing': 0.08, 'text-padding': 12 }, paint: { ...halo, 'text-color': c.faint },
    },
    {
      id: 'country-names', type: 'symbol', ...base, 'source-layer': 'places', maxzoom: 6, filter: is('kind', 'country'),
      layout: { ...text, 'text-size': byZoom(1, 10, 5, 15), 'text-padding': 6, 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'population_rank'], 0]] }, paint: { ...halo, 'text-color': c.faint },
    },
  ];

  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const own: LayerSpecification[] = [
    { id: 'area', type: 'fill', source: 'own', filter: shape('area'), paint: { 'fill-color': c.accent, 'fill-opacity': dark ? 0.18 : 0.13 } },
    { id: 'area-edge', type: 'line', source: 'own', filter: shape('area'), paint: { 'line-color': c.accent, 'line-width': 1, 'line-opacity': 0.5 } },
    { id: 'line-casing', type: 'line', source: 'own', filter: line(false), layout: round, paint: { 'line-color': c.casing, 'line-width': 5 } },
    { id: 'line', type: 'line', source: 'own', filter: line(false), layout: round, paint: { 'line-color': c.accent, 'line-width': 2.5 } },
    { id: 'line-dashed', type: 'line', source: 'own', filter: line(true), layout: round, paint: { 'line-color': c.accent, 'line-width': 2, 'line-dasharray': [0.1, 2.2] } },
    { id: 'hops', type: 'circle', source: 'own', filter: ['==', ['get', 'kind'], 'hop'], paint: { 'circle-color': c.accent, 'circle-radius': 3.5, 'circle-stroke-color': c.casing, 'circle-stroke-width': 1.5 } },
    { id: 'sites', type: 'circle', source: 'own', filter: ['==', ['get', 'kind'], 'site'], paint: { 'circle-color': c.dot, 'circle-radius': 5, 'circle-stroke-color': c.accent, 'circle-stroke-width': 2.5 } },
    { id: 'main', type: 'circle', source: 'own', filter: ['==', ['get', 'kind'], 'main'], paint: { 'circle-color': c.accent, 'circle-radius': 7, 'circle-stroke-color': c.dot, 'circle-stroke-width': 3 } },
    {
      id: 'labels', type: 'symbol', source: 'own', filter: ['all', shape('point'), ['!=', ['get', 'label'], '']] as FilterSpecification,
      layout: {
        'text-font': FONT, 'text-field': ['get', 'label'], 'text-size': 14, 'text-max-width': 20, 'text-padding': 5,
        'symbol-sort-key': ['match', ['get', 'kind'], 'site', 0, 'main', 1, 2],
        'text-variable-anchor-offset': ['match', ['get', 'side'], 'left', ['literal', [...LEFT, ...RIGHT, ...ABOVE]], ['literal', [...RIGHT, ...LEFT, ...ABOVE]]], 'text-justify': 'auto',
      },
      paint: { 'text-color': dark ? '#ffffff' : '#1b1d22', 'text-halo-color': c.halo, 'text-halo-width': 2 },
    },
  ];

  return {
    version: 8,
    sources: {
      world: { type: 'vector', url: tiles },
      own: { type: 'geojson', data: { type: 'FeatureCollection', features } },
    },
    layers: [...world, ...own],
  };
}

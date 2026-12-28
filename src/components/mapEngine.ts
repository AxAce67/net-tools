import 'maplibre-gl/dist/maplibre-gl.css';
import { addProtocol, getVersion, Map as MapLibre, setWorkerUrl, type LngLatBoundsLike } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import type { Locale } from '@/i18n/locales';
import { mapGeometry, type MapLine, type MapPoint } from './mapLayout';
import { mapStyle } from './mapStyle';

// The drawing side of WorldMap (MapLibre, on the graphics chip). Loaded only
// by pages that show a map. Both files come from this site (see
// scripts/prepare-map.sh); no map service is contacted.

const MAP_FILE = '/map/world-20261228.pmtiles';
setWorkerUrl(`/map/worker-${getVersion()}.mjs`);
addProtocol('pmtiles', new Protocol().tile);

export type View = { points: MapPoint[]; lines: MapLine[]; dark: boolean; locale: Locale };
export type MapTexts = { title: string; wheel: string; wheelMac: string; touch: string };
type Drawn = { map: MapLibre; canvas: HTMLElement; onMoved: (moved: boolean) => void };

// Leaving a page keeps its map for a moment. Switching the language, or going
// to another page with a map, then moves it over instead of starting anew.
let parked: { drawn: Drawn; timer: ReturnType<typeof setTimeout> } | null = null;

function create(): Drawn {
  const canvas = document.createElement('div');
  canvas.style.cssText = 'position:absolute;inset:0';
  const map = new MapLibre({
    container: canvas,
    attributionControl: false,
    cooperativeGestures: true,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxZoom: 9,
    fadeDuration: 150,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  const drawn: Drawn = { map, canvas, onMoved: () => {} };
  map.on('movestart', (event) => {
    if ((event as { originalEvent?: Event }).originalEvent) drawn.onMoved(true);
  });
  return drawn;
}

/** Show a map inside `box`. Throws when the browser cannot draw one (no WebGL). */
export function attachMap(box: HTMLElement, texts: MapTexts, onMoved: (moved: boolean) => void) {
  let drawn: Drawn;
  if (parked) {
    clearTimeout(parked.timer);
    drawn = parked.drawn;
    parked = null;
  } else {
    drawn = create();
  }
  const { map, canvas } = drawn;
  drawn.onMoved = onMoved;
  Object.assign(map._locale, {
    'CooperativeGesturesHandler.WindowsHelpText': texts.wheel,
    'CooperativeGesturesHandler.MacHelpText': texts.wheelMac,
    'CooperativeGesturesHandler.MobileHelpText': texts.touch,
  });
  map.cooperativeGestures.disable();
  map.cooperativeGestures.enable();
  map.getCanvas().setAttribute('aria-label', texts.title);
  box.append(canvas);
  map.resize();

  let bounds: LngLatBoundsLike | null = null;
  let shown = '';
  const fit = (animate: boolean) => {
    onMoved(false);
    const { clientWidth: width, clientHeight: height } = box;
    const side = Math.min(110, width / 5); // room for a label beside the outermost point
    if (bounds) map.fitBounds(bounds, { padding: { top: Math.min(56, height / 6), bottom: Math.min(40, height / 7), left: side, right: side }, maxZoom: 7, animate, duration: 600 });
    else map.jumpTo({ center: [0, 25], zoom: 0.5 });
  };

  return {
    show({ points, lines, dark, locale }: View) {
      const geometry = mapGeometry(points, lines);
      map.setStyle(mapStyle(dark, locale, `pmtiles://${location.origin}${MAP_FILE}`, geometry.features), { diff: true });
      // Move only when the places change, not for a new label, colour or language.
      const places = JSON.stringify(geometry.bounds);
      if (places === shown) return;
      const first = shown === '';
      shown = places;
      bounds = geometry.bounds;
      fit(!first);
    },
    zoom(by: 1 | -1) {
      onMoved(true);
      map.easeTo({ zoom: map.getZoom() + by, duration: 250 });
    },
    reset: () => fit(true),
    resize() {
      map.resize();
    },
    detach() {
      drawn.onMoved = () => {};
      canvas.remove();
      if (parked) {
        clearTimeout(parked.timer);
        parked.drawn.map.remove();
      }
      const timer = setTimeout(() => {
        map.remove();
        parked = null;
      }, 5000);
      parked = { drawn, timer };
    },
  };
}
export type AttachedMap = ReturnType<typeof attachMap>;

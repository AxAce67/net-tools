'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import type { MapLine, MapPoint } from './mapLayout';
import type { AttachedMap } from './mapEngine';
import { useDark } from './theme';

// A map of the given places and lines, fitted to them. The frame is here; the
// drawing is in mapEngine.ts, fetched the first time a map is shown.

const TEXT = {
  ja: { title: '地図', in: '拡大', out: '縮小', reset: '元に戻す', wheel: '地図を拡大するには Ctrl を押しながらスクロール', wheelMac: '地図を拡大するには ⌘ を押しながらスクロール', touch: '地図は 2 本の指で動かせます' },
  en: { title: 'Map', in: 'Zoom in', out: 'Zoom out', reset: 'Reset', wheel: 'Use Ctrl + scroll to zoom the map', wheelMac: 'Use ⌘ + scroll to zoom the map', touch: 'Use two fingers to move the map' },
};

type Engine = typeof import('./mapEngine');
let engine: Engine | null = null;

export default function WorldMap({ points, lines = [], tall }: { points: MapPoint[]; lines?: MapLine[]; /** A little higher on wide screens. */ tall?: boolean }) {
  const locale = useLocale();
  const text = TEXT[locale];
  const dark = useDark();
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<AttachedMap | null>(null);
  const [loaded, setLoaded] = useState(engine);
  const [moved, setMoved] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (loaded) return;
    let live = true;
    import('./mapEngine')
      .then((module) => {
        engine = module;
        if (live) setLoaded(module);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [loaded]);

  // Before paint, so that a map carried over from the last page never blinks.
  useLayoutEffect(() => {
    if (!loaded || !boxRef.current) return;
    let map: AttachedMap;
    try {
      map = loaded.attachMap(boxRef.current, TEXT[locale], setMoved);
    } catch {
      setFailed(true); // no WebGL
      return;
    }
    mapRef.current = map;
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(boxRef.current);
    return () => {
      observer.disconnect();
      map.detach();
      mapRef.current = null;
    };
  }, [loaded, locale]);

  // Parents pass fresh arrays on every render; the content is what counts.
  const content = JSON.stringify([points, lines]);
  useLayoutEffect(() => {
    const [p, l] = JSON.parse(content) as [MapPoint[], MapLine[]];
    mapRef.current?.show({ points: p, lines: l, dark, locale });
  }, [content, dark, locale, loaded]);

  if (failed) return null;
  const button = 'inline-flex h-10 min-w-10 items-center justify-center rounded-full border border-border bg-card px-3 text-sm text-foreground shadow-sm hover:bg-accent';
  return (
    <div
      role="group"
      aria-label={[text.title, ...points.map((p) => p.label).filter(Boolean)].join(': ')}
      className={`relative isolate overflow-hidden rounded-3xl bg-[var(--map-water)] ${tall ? 'h-72 sm:h-[380px]' : 'h-72 sm:h-[400px]'}`}
    >
      <div ref={boxRef} className="absolute inset-0" />
      <div className="absolute right-3 top-3 flex gap-1.5">
        <button type="button" className={button} aria-label={text.in} title={text.in} onClick={() => mapRef.current?.zoom(1)}>
          <Plus aria-hidden className="size-4" />
        </button>
        <button type="button" className={button} aria-label={text.out} title={text.out} onClick={() => mapRef.current?.zoom(-1)}>
          <Minus aria-hidden className="size-4" />
        </button>
        {moved && (
          <button type="button" className={button} onClick={() => mapRef.current?.reset()}>
            {text.reset}
          </button>
        )}
      </div>
      <a
        href="https://www.openstreetmap.org/copyright"
        rel="noopener"
        className="absolute bottom-0 right-0 rounded-tl-xl bg-card/80 px-2.5 py-0.5 text-[11px] text-muted-foreground"
      >
        © OpenStreetMap
      </a>
    </div>
  );
}

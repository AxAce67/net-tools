'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { geoCircle, geoEqualEarth, geoGraticule10, geoInterpolate, geoPath, type GeoPermissibleObjects, type GeoProjection } from 'd3-geo';
import { Minus, Plus } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { centreLongitude, placeLabels, type MapLine, type MapPoint } from './mapLayout';
import { loadShapes, type Detail, type Shapes } from './mapShapes';

// A map drawn in the browser from this site's own copy of the world
// (Natural Earth via world-atlas, in /geo). No map service is contacted.
// It starts fitted to the points and lines (a single point gets a region
// about 700 km wide) and can be zoomed (buttons, pinch, Ctrl/⌘ + wheel,
// double-click) and dragged. Finer coastline files load only when zoomed in.
// Labels are placed beside their point where they cover no line or point.

type View = { k: number; dx: number; dy: number; for: unknown };

const BUTTONS = {
  ja: { in: '拡大', out: '縮小', reset: '元に戻す', hint: 'ドラッグで移動、ピンチか Ctrl/⌘ + スクロールで拡大縮小' },
  en: { in: 'Zoom in', out: 'Zoom out', reset: 'Reset', hint: 'Drag to move; pinch or Ctrl/⌘ + scroll to zoom' },
};

export default function WorldMap({ points, lines = [], tall }: { points: MapPoint[]; lines?: MapLine[]; /** Height in pixels on screens wider than a phone. */ tall?: number }) {
  const text = BUTTONS[useLocale()];

  // Drawn at the size it is shown, so labels stay readable on a phone.
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(840);
  useLayoutEffect(() => {
    const box = boxRef.current!;
    const measure = () => setWidth(Math.max(280, Math.round(box.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const height = width < 400 ? 260 : (tall ?? (width < 560 ? 280 : 400));
  const margin = width < 560 ? 28 : 40;

  // Parents pass fresh arrays on every render; the content is what counts.
  const content = JSON.stringify([points, lines]);

  // What the view must contain: the points and the drawn (curved) lines, or
  // a small circle around a lone point.
  const target = useMemo<GeoPermissibleObjects>(() => {
    const coords = [...points.map((p) => [p.lon, p.lat] as [number, number]), ...lines.flatMap((l) => l.points)];
    if (coords.length === 0) return { type: 'Sphere' };
    if (coords.length === 1 || coords.every((c) => Math.abs(c[0] - coords[0][0]) < 0.5 && Math.abs(c[1] - coords[0][1]) < 0.5)) {
      // About 700 km across, or wider when the place is known only roughly.
      const spread = Math.max(1.2, ...points.map((p) => (p.radius ?? 0) / 111));
      return geoCircle().center(coords[0]).radius(Math.min(spread, 20))();
    }
    return {
      type: 'GeometryCollection',
      geometries: [{ type: 'MultiPoint', coordinates: coords }, ...lines.filter((l) => l.points.length > 1).map((l) => ({ type: 'LineString', coordinates: l.points }))],
    } as GeoPermissibleObjects;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  const centre = useMemo(
    () =>
      centreLongitude(
        [...points.map((p) => p.lon), ...lines.flatMap((l) => l.points.map((c) => c[0]))],
        lines.flatMap((l) => l.points.slice(1).map((c, i) => [l.points[i][0], c[0]] as [number, number])),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content],
  );

  // The fitted starting view.
  const base = useMemo(() => {
    const whole = geoEqualEarth().rotate([-centre, 0]).fitSize([width, height], { type: 'Sphere' });
    const p = geoEqualEarth().rotate([-centre, 0]).fitExtent(
      [
        [margin, margin],
        [width - margin, height - margin],
      ],
      target,
    );
    // Never start further out than the whole world.
    if (p.scale() < whole.scale()) p.fitSize([width, height], { type: 'Sphere' });
    return { scale: p.scale(), translate: p.translate(), whole: whole.scale() };
  }, [target, width, height, margin, centre]);

  // The visitor's zoom and drag on top of it; reset when the content changes.
  const [rawView, setView] = useState<View>({ k: 1, dx: 0, dy: 0, for: content });
  const view = rawView.for === content ? rawView : { k: 1, dx: 0, dy: 0, for: content };
  const minK = Math.min(1, (base.whole * 0.9) / base.scale);
  const maxK = (base.whole * 150) / base.scale;

  // While dragging or pinching, the drawn map is only moved and scaled as a
  // picture (an SVG transform, no React render); the outlines are projected
  // again once, when the gesture ends. Re-projecting the coastlines on every
  // pointer move made dragging sluggish.
  const layerRef = useRef<SVGGElement>(null);
  const live = useRef({ s: 1, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const frame = useRef(0);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const paint = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const { s, tx, ty } = live.current;
      layerRef.current?.setAttribute('transform', `translate(${tx} ${ty}) scale(${s})`);
    });
  };
  const commit = () => {
    clearTimeout(settle.current);
    const { s, tx, ty } = live.current;
    if (s === 1 && tx === 0 && ty === 0) return;
    // screen' = s * screen + t, so k' = k * s and d' = s * d + t.
    setView((current) => {
      const v = current.for === content ? current : { k: 1, dx: 0, dy: 0, for: content };
      return { k: v.k * s, dx: s * v.dx + tx, dy: s * v.dy + ty, for: content };
    });
  };
  const commitSoon = () => {
    clearTimeout(settle.current);
    settle.current = setTimeout(commit, 200);
  };
  const zoomAt = (factor: number, cx: number, cy: number, now = false) => {
    const current = viewRef.current.k * live.current.s;
    const k = Math.min(maxK, Math.max(minK, current * factor));
    const f = k / current;
    const l = live.current;
    // Keep the point under (cx, cy) where it is.
    live.current = { s: l.s * f, tx: cx - (cx - l.tx) * f, ty: cy - (cy - l.ty) * f };
    paint();
    if (now) commit();
    else commitSoon();
  };
  const panBy = (x: number, y: number) => {
    live.current = { ...live.current, tx: live.current.tx + x, ty: live.current.ty + y };
    paint();
  };
  // The new projection is on screen: drop the temporary transform in the same frame.
  useLayoutEffect(() => {
    cancelAnimationFrame(frame.current);
    live.current = { s: 1, tx: 0, ty: 0 };
    layerRef.current?.removeAttribute('transform');
  }, [view.k, view.dx, view.dy, content]);

  const projection: GeoProjection = useMemo(
    () =>
      geoEqualEarth()
        .rotate([-centre, 0])
        .scale(base.scale * view.k)
        .translate([base.translate[0] * view.k + view.dx, base.translate[1] * view.k + view.dy])
        // Cut shapes to the visible box (with a margin, so a drag shows no empty
        // edges before it ends): a zoomed-in map need not carry the whole world.
        .clipExtent([
          [-width / 2, -height / 2],
          [width * 1.5, height * 1.5],
        ]),
    [centre, base, view.k, view.dx, view.dy, width, height],
  );

  const zoom = projection.scale() / base.whole;
  const detail: Detail = zoom > 12 ? '10m' : zoom > 3 ? '50m' : '110m';
  const [shapes, setShapes] = useState<Shapes | null>(null);

  useEffect(() => {
    let live = true;
    // Coarse first so something shows at once, then the finer file if needed.
    void loadShapes('110m').then((s) => live && setShapes((current) => current ?? s));
    if (detail !== '110m') void loadShapes(detail).then((s) => live && s && setShapes(s));
    return () => {
      live = false;
    };
  }, [detail]);

  const path = useMemo(() => geoPath(projection), [projection]);
  const graticule = useMemo(() => geoGraticule10(), []);
  const drawn = useMemo(
    () => ({
      graticule: path(graticule) ?? '',
      land: shapes ? (path(shapes.land) ?? '') : '',
      borders: shapes ? (path(shapes.borders) ?? '') : '',
    }),
    [path, graticule, shapes],
  );

  // Screen positions of the points, dots along each line, and the labels.
  const projected = points.map((p) => {
    const xy = projection([p.lon, p.lat]);
    return xy ? { ...p, x: xy[0], y: xy[1] } : null;
  });
  const lineDots = useMemo(() => {
    const dots: [number, number][] = [];
    for (const line of lines) {
      for (let i = 1; i < line.points.length; i++) {
        const step = geoInterpolate(line.points[i - 1], line.points[i]);
        for (let t = 0; t <= 1; t += 1 / 48) {
          const xy = projection(step(t));
          if (xy) dots.push([xy[0], xy[1]]);
        }
      }
    }
    return dots;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, projection]);
  const labels = placeLabels(
    projected.filter((p): p is NonNullable<typeof p> => p !== null),
    lineDots,
    width,
    height,
  );

  // Pointer handling: one pointer drags, two pinch.
  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const toSvg = (clientX: number, clientY: number): [number, number] => {
    const rect = svgRef.current!.getBoundingClientRect();
    return [((clientX - rect.left) / rect.width) * width, ((clientY - rect.top) / rect.height) * height];
  };
  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const all = [...pointers.current.entries()];
    if (all.length === 1) {
      const [ax, ay] = toSvg(prev.x, prev.y);
      const [bx, by] = toSvg(e.clientX, e.clientY);
      panBy(bx - ax, by - ay);
    } else if (all.length === 2) {
      const other = all.find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      const [cx, cy] = toSvg((e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
      if (before > 0) zoomAt(after / before, cx, cy);
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) commit();
  };

  // The wheel zooms only with Ctrl/⌘ (also what a trackpad pinch sends), so
  // plain scrolling still scrolls the page. Needs a non-passive listener.
  const zoomRef = useRef(zoomAt);
  useEffect(() => {
    zoomRef.current = zoomAt;
  });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      zoomRef.current(Math.exp(-e.deltaY * 0.01), ((e.clientX - rect.left) / rect.width) * width, ((e.clientY - rect.top) / rect.height) * height);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [width, height]);

  const moved = view.k !== 1 || view.dx !== 0 || view.dy !== 0;
  const button = 'inline-flex h-10 min-w-10 items-center justify-center rounded-full border border-border bg-card px-3 text-sm text-foreground shadow-sm hover:bg-accent';

  return (
    <div ref={boxRef} className="relative overflow-hidden rounded-3xl bg-[var(--map-water)]">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full cursor-grab touch-pan-y select-none active:cursor-grabbing"
        role="img"
        aria-label={points.map((p) => p.label).filter(Boolean).join(', ')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          const [x, y] = toSvg(e.clientX, e.clientY);
          zoomAt(2, x, y, true);
        }}
      >
        <g ref={layerRef}>
          <path d={drawn.graticule} fill="none" stroke="var(--map-line)" strokeWidth={0.5} />
          {shapes && (
            <>
              <path d={drawn.land} fill="var(--map-land)" stroke="none" />
              <path d={drawn.borders} fill="none" stroke="var(--map-line)" strokeWidth={0.5} />
            </>
          )}
          {lines.map((line, i) => (
            <path
              key={i}
              d={path({ type: 'LineString', coordinates: line.points }) ?? ''}
              fill="none"
              stroke="var(--primary)"
              strokeWidth={1.25}
              strokeDasharray={line.dashed ? '4 4' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {projected.map((point, i) => {
            if (!point) return null;
            const main = point.kind !== 'hop' && point.kind !== 'site';
            return (
              <g key={i}>
                {main && <circle cx={point.x} cy={point.y} r={11} fill="none" stroke="var(--primary)" strokeWidth={1} opacity={0.5} />}
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={point.kind === 'hop' ? 2.5 : 4.5}
                  fill={point.kind === 'site' ? 'var(--card)' : 'var(--primary)'}
                  stroke="var(--primary)"
                  strokeWidth={1.5}
                />
              </g>
            );
          })}
          {labels.map((l, i) => (
            <text
              key={i}
              x={l.x}
              y={l.y}
              textAnchor={l.anchor}
              dominantBaseline="central"
              fontSize={l.size}
              fontWeight={600}
              fill="var(--foreground)"
              stroke="var(--map-land)"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {l.label}
            </text>
          ))}
        </g>
      </svg>
      <div className="absolute right-3 top-3 flex gap-1.5">
        <button type="button" className={button} aria-label={text.in} title={text.in} onClick={() => zoomAt(2, width / 2, height / 2, true)}>
          <Plus aria-hidden className="size-4" />
        </button>
        <button type="button" className={button} aria-label={text.out} title={text.out} onClick={() => zoomAt(0.5, width / 2, height / 2, true)}>
          <Minus aria-hidden className="size-4" />
        </button>
        {moved && (
          <button type="button" className={button} onClick={() => setView({ k: 1, dx: 0, dy: 0, for: content })}>
            {text.reset}
          </button>
        )}
      </div>
      <p className="sr-only">{text.hint}</p>
    </div>
  );
}

// Where things go on WorldMap: which longitude to centre on, and where labels
// fit. Plain arithmetic, no drawing.

export type MapPoint = { lat: number; lon: number; label?: string; kind?: 'main' | 'site' | 'hop'; /** km it may be off; widens a lone point's view */ radius?: number | null };
export type MapLine = { points: [number, number][]; dashed?: boolean }; // [lon, lat] pairs

// The longitude to put in the middle. The map's edge (opposite the middle)
// goes where it cuts the fewest lines, and among those, furthest from any
// point, so routes across the Pacific are not split between both edges.
export function centreLongitude(longitudes: number[], segments: [number, number][]): number {
  if (longitudes.length === 0) return 0;
  const norm = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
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

type Box = { x: number; y: number; w: number; h: number };
type Placed = { x: number; y: number; anchor: 'start' | 'middle' | 'end'; label: string; size: number };

function textWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) w += ch.charCodeAt(0) > 0x2e80 ? size : size * 0.62;
  return w;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Try eight spots around each point and keep the one that covers the fewest
// lines, points and earlier labels (and stays inside the map).
export function placeLabels(points: { x: number; y: number; label?: string; kind?: MapPoint['kind'] }[], lineDots: [number, number][], width: number, height: number): Placed[] {
  const taken: Box[] = points.map((p) => ({ x: p.x - 12, y: p.y - 12, w: 24, h: 24 }));
  const placed: Placed[] = [];
  const order = points.map((p, i) => i).sort((a, b) => (points[a].kind === 'main' ? -1 : 0) - (points[b].kind === 'main' ? -1 : 0));
  for (const i of order) {
    const p = points[i];
    if (!p.label) continue;
    const size = p.kind === 'hop' ? 11 : 14;
    const w = textWidth(p.label, size) + 4;
    const h = size + 4;
    const gap = 12;
    const spots: [Box, Placed['anchor'], number, number][] = [
      [{ x: p.x + gap, y: p.y - h / 2, w, h }, 'start', p.x + gap + 2, p.y],
      [{ x: p.x + gap - 4, y: p.y - gap - h, w, h }, 'start', p.x + gap - 2, p.y - gap - h / 2],
      [{ x: p.x + gap - 4, y: p.y + gap, w, h }, 'start', p.x + gap - 2, p.y + gap + h / 2],
      [{ x: p.x - gap - w, y: p.y - h / 2, w, h }, 'end', p.x - gap - 2, p.y],
      [{ x: p.x - gap - w + 4, y: p.y - gap - h, w, h }, 'end', p.x - gap + 2, p.y - gap - h / 2],
      [{ x: p.x - gap - w + 4, y: p.y + gap, w, h }, 'end', p.x - gap + 2, p.y + gap + h / 2],
      [{ x: p.x - w / 2, y: p.y - gap - h - 2, w, h }, 'middle', p.x, p.y - gap - h / 2 - 2],
      [{ x: p.x - w / 2, y: p.y + gap + 2, w, h }, 'middle', p.x, p.y + gap + h / 2 + 2],
    ];
    let best: { score: number; spot: (typeof spots)[number] } | null = null;
    for (const spot of spots) {
      const [box] = spot;
      let score = 0;
      if (box.x < 2 || box.y < 2 || box.x + box.w > width - 2 || box.y + box.h > height - 2) score += 1000;
      for (const t of taken) if (overlaps(box, t)) score += 50;
      for (const [x, y] of lineDots) if (x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h) score += 1;
      if (!best || score < best.score) best = { score, spot };
      if (score === 0) break;
    }
    if (!best) continue;
    const [box, anchor, x, y] = best.spot;
    taken.push(box);
    placed.push({ x, y, anchor, label: p.label, size });
  }
  return placed;
}

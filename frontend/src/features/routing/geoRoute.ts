/** Routes over mapped OSM corridor segments; incomplete same-floor paths are
 * shown as estimates. Geographic coordinates use x = longitude, y = latitude.
 */
type Circulation = { features: Array<{ properties: { level?: string | null; repeat_on?: string | null; kind?: string }; geometry: { type: string; coordinates: unknown } }> };
let circulation: Circulation | null = null;
export function setRoutingData(data: Circulation | null) {
  circulation = data?.features.some((f) => f.properties?.kind === 'corridor' && f.geometry?.type === 'LineString' && Array.isArray(f.geometry.coordinates) && f.geometry.coordinates.length > 1) ? data : null;
}
import type { Route } from '../../types';
type Point = { x: number; y: number; floor: number };
type Edge = { to: string; meters: number; kind: string };
type Segment = { a: Point; b: Point; aId: string; bId: string };
const key = (x: number, y: number, floor: number) => `${x.toFixed(7)},${y.toFixed(7)},${floor}`;
export function distance(a: Point, b: Point): number {
  const r = Math.PI / 180, dy = (b.y - a.y) * r, dx = (b.x - a.x) * r;
  const h = Math.sin(dy / 2) ** 2 + Math.cos(a.y * r) * Math.cos(b.y * r) * Math.sin(dx / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
function projection(point: Point, segment: Segment): Point {
  const scale = Math.cos(point.y * Math.PI / 180);
  const dx = (segment.b.x - segment.a.x) * scale, dy = segment.b.y - segment.a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, (((point.x - segment.a.x) * scale) * dx + (point.y - segment.a.y) * dy) / length)) : 0;
  return { x: segment.a.x + t * (segment.b.x - segment.a.x), y: segment.a.y + t * (segment.b.y - segment.a.y), floor: point.floor };
}
function estimatedDirect(start: Point, end: Point): Route | null {
  if (start.floor !== end.floor || start.floor === -999) return null;
  const meters = Math.round(distance(start, end));
  return { from_node: 'position', to_node: 'destination', path: [start, end], distance_m: meters,
    minutes: Math.max(1, Math.ceil(meters / 72)), estimated: true,
    steps: ['Approximate direct line — may cross obstacles. Follow airport signs.'] };
}
export function geographicRoute(start: Point, end: Point, _accessible: boolean): Route | null {
  if (!circulation || start.floor === -999 || end.floor === -999) return null;
  const nodes = new Map<string, Point>(), edges = new Map<string, Edge[]>(), segments: Segment[] = [];
  const add = (p: Point) => { const id = key(p.x, p.y, p.floor); nodes.set(id, p); if (!edges.has(id)) edges.set(id, []); return id; };
  const connect = (a: string, b: string, meters: number, kind: string) => { edges.get(a)!.push({to:b, meters, kind}); edges.get(b)!.push({to:a, meters, kind}); };
  const elevators: { x: number; y: number; floors: number[] }[] = [];
  for (const f of circulation.features) {
    const tag = f.properties.level ?? f.properties.repeat_on;
    const floors = String(tag ?? '').split(';').map(x => x.trim()).filter(x => /^-?\d+$/.test(x)).map(Number);
    if (f.properties.kind === 'elevator' && f.geometry.type === 'Point') { const c = f.geometry.coordinates as number[]; elevators.push({x:c[0], y:c[1], floors}); continue; }
    if (f.geometry.type !== 'LineString' || floors.length !== 1 || f.properties.kind !== 'corridor') continue;
    const coords = f.geometry.coordinates as number[][];
    for (let i = 1; i < coords.length; i++) {
      const a = {x:coords[i-1][0],y:coords[i-1][1],floor:floors[0]}, b = {x:coords[i][0],y:coords[i][1],floor:floors[0]};
      const aId = add(a), bId = add(b); connect(aId, bId, distance(a,b), 'corridor'); segments.push({a,b,aId,bId});
    }
  }
  // Floors connect only where a mapped lift shares an exact vertex with both corridors.
  for (const e of elevators) for (let i=0;i<e.floors.length;i++) for (let j=i+1;j<e.floors.length;j++) {
    const a = key(e.x,e.y,e.floors[i]), b = key(e.x,e.y,e.floors[j]); if (edges.has(a) && edges.has(b)) connect(a,b,0,'lift');
  }
  function nearest(p: Point) {
    let result: {segment: Segment; point: Point; meters: number} | null = null;
    for (const segment of segments) if (segment.a.floor === p.floor) {
      const point = projection(p, segment), meters = distance(p, point);
      if (!result || meters < result.meters) result = {segment, point, meters};
    }
    return result;
  }
  const first = nearest(start), last = nearest(end);
  if (!first || !last) return estimatedDirect(start, end);
  const from = add(first.point), to = add(last.point);
  for (const [id, hit] of [[from, first], [to, last]] as const) {
    connect(id, hit.segment.aId, distance(hit.point, hit.segment.a), 'corridor');
    connect(id, hit.segment.bId, distance(hit.point, hit.segment.b), 'corridor');
  }
  if (first.segment === last.segment) connect(from, to, distance(first.point, last.point), 'corridor');
  const best = new Map<string, number>([[from, 0]]), previous = new Map<string, {id: string; kind: string}>(), visited = new Set<string>();
  while (!visited.has(to)) {
    let current = '', score = Infinity;
    for (const [id,d] of best) if (!visited.has(id) && d < score) { current = id; score = d; }
    if (!current) return estimatedDirect(start, end);
    visited.add(current);
    for (const edge of edges.get(current) ?? []) { const d = score + edge.meters; if (d < (best.get(edge.to) ?? Infinity)) { best.set(edge.to,d); previous.set(edge.to,{id:current,kind:edge.kind}); } }
  }
  const ids = [to]; while (ids[0] !== from) { const p = previous.get(ids[0]); if (!p) return estimatedDirect(start,end); ids.unshift(p.id); }
  const estimated = first.meters > 0.5 || last.meters > 0.5;
  const meters = Math.round((best.get(to) ?? 0) + first.meters + last.meters);
  const steps: string[] = estimated ? ['Estimated connections — follow airport signs.'] : [];
  for (let i=1;i<ids.length;i++) if (previous.get(ids[i])?.kind === 'lift') steps.push(`Take the lift to level ${nodes.get(ids[i])!.floor}`);
  if (!steps.length) steps.push(`Follow the mapped corridor for ${meters} m`);
  return {from_node:from,to_node:to,path:[start,...ids.map(id=>nodes.get(id)!),end],distance_m:meters,minutes:Math.max(1,Math.ceil(meters/72)),steps,estimated};
}

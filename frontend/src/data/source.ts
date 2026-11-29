/**
 * Data source with the one-flag fallback (assignment contract):
 * backend first when configured, bundled JSON when offline/failing.
 * Routing is ALWAYS available — local Dijkstra covers backend outages.
 */
import type { Place } from "../types";
import { airportCode, mapBaseUrl } from "../features/map/mapUrl";
import { setRoutingData } from "../features/routing/geoRoute";

export interface GraphNode {
  id: string;
  x: number;
  y: number;
  floor: number;
  label?: string;
}

export type GraphEdgeKind = "walk" | "lift" | "escalator";

export interface GraphEdge {
  a: string;
  b: string;
  kind: GraphEdgeKind;
}

export interface NavigationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export async function loadPlaces(): Promise<{ places: Place[]; floors: number[]; defaultFloor: number | null }> {
  const base = `${mapBaseUrl()}airports/${encodeURIComponent(airportCode())}/`;
  const read = async (name: string) => { try { const res = await fetch(base + name); return res.ok ? await res.json() : null; } catch { return null; } };
  const [config, pois, circulation] = await Promise.all([read("config.json"), read("osm_pois.json"), read("circulation.json")]);
  setRoutingData(circulation && Array.isArray(circulation.features) ? circulation : null);
  const places: Place[] = (Array.isArray(pois) ? pois : []).flatMap((p) => {
    const levels = String(p.floor_tag ?? p.repeat_on ?? "").split(";").filter((f: string) => /^-?\d+$/.test(f.trim())).map(Number);
    return (levels.length ? levels : [-999]).map((floor: number) => ({
      id: `osm_${p.osm_id}_${floor}`, name: p.name || p.category, category: p.category as Place["category"],
      node_id: "", x: p.lon, y: p.lat, floor, zone: "unknown" as const, source: "OSM", hours: p.hours ?? undefined,
    }));
  });
  const floors = new Set<number>();
  for (const f of Array.isArray(config?.floors) ? config.floors : []) if (typeof (typeof f === "number" ? f : f.floor) === "number" && Number.isFinite(typeof f === "number" ? f : f.floor)) floors.add(typeof f === "number" ? f : f.floor);
  for (const p of places) if (p.floor !== -999) floors.add(p.floor);
  for (const f of circulation?.features ?? []) for (const level of String(f.properties?.level ?? f.properties?.repeat_on ?? "").split(";")) if (/^-?\d+$/.test(level.trim())) floors.add(Number(level));
  const defaultFloor = typeof config?.default_floor === "number" ? config.default_floor : null;
  if (defaultFloor !== null) floors.add(defaultFloor);
  return { places, floors: [...floors].sort((a,b) => b-a), defaultFloor };
}

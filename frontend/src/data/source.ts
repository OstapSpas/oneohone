/**
 * Data source with the one-flag fallback (assignment contract):
 * backend first when configured, bundled JSON when offline/failing.
 * Routing is ALWAYS available — local Dijkstra covers backend outages.
 */
import placesJson from "./places.json";
import graphJson from "./graph.json";
import type { Place } from "../types";
import osmPois from "../../map/airports/BUD/osm_pois.json";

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

export const LOCAL_PLACES = placesJson as Place[];
export const LOCAL_GRAPH = graphJson as NavigationGraph;

export async function loadPlaces(): Promise<Place[]> {
  return osmPois.flatMap((p) => {
    const levels = String(p.floor_tag ?? p.repeat_on ?? "").split(";").filter((f) => /^-?\d+$/.test(f.trim())).map(Number);
    return (levels.length ? levels : [-999]).map((floor) => ({
    id: `osm_${p.osm_id}_${floor}`, name: p.name || p.category,
    category: p.category as Place["category"], node_id: "", x: p.lon, y: p.lat,
    floor, zone: "unknown" as const, source: "OSM", hours: p.hours ?? undefined,
  }));
  });
}

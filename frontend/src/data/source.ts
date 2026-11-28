/**
 * Data source with the one-flag fallback (assignment contract):
 * backend first when configured, bundled JSON when offline/failing.
 * Routing is ALWAYS available — local Dijkstra covers backend outages.
 */
import placesJson from "./places.json";
import graphJson from "./graph.json";
import { USE_LOCAL_DATA } from "../config";
import { getPlaces } from "../api/client";
import type { Place } from "../types";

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
  if (!USE_LOCAL_DATA) {
    try {
      const remote = await getPlaces();
      if (remote.length > 0) return remote;
    } catch {
      // fall through to local data
    }
  }
  return LOCAL_PLACES;
}

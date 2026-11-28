/**
 * Map slice — Frontend 2 owns this store (Frontend 1 owns sessionStore).
 * Holds everything <AirportMap /> renders, the floor selector, filter state
 * and the active navigation (local Dijkstra route + demo walk advancement).
 */
import { create } from "zustand";
import type { Place, PlaceCategory, Route } from "../types";
import type { CurrentPosition } from "../features/map/web/bridge";
import { findRoute } from "../features/routing/dijkstra";
import { LOCAL_GRAPH, type NavigationGraph } from "../data/source";

export interface MapStore {
  floor: number;
  places: Place[];
  route: Route | null;
  /** Per-transition "lift" | "escalator", index-aligned with route transitions. */
  transitionKinds: string[];
  current: CurrentPosition | null;
  currentNodeId: string | null;
  /** Non-empty → all other places render dimmed (filters / chat results). */
  highlightIds: string[];
  selectedPlaceId: string | null;
  /** Id a camera/focus action should pan to (consumed by AirportMap). */
  focusPlaceId: string | null;
  /** Always 0 — routes are displayed statically, with no simulated movement. */
  walkedIndex: number;
  /** Place the displayed route is heading to. */
  navDestPlaceId: string | null;
  /** Destination requested before the user's location was known; planned as
   * soon as both endpoints exist. */
  pendingDestPlaceId: string | null;
  /** True after Start walking (23:5 active-guidance chrome: banner + progress
   * card). The route itself stays static — no simulated movement. */
  navigating: boolean;
  avoidStairs: boolean;
  /** True while the user is placing their position on the map. */
  manualMode: boolean;
  filterCategory: PlaceCategory | null;
  toast: { title: string; sub?: string } | null;

  setFloor: (floor: number) => void;
  setPlaces: (places: Place[]) => void;
  setRoute: (route: Route | null, transitionKinds?: string[]) => void;
  setCurrent: (current: CurrentPosition | null) => void;
  setCurrentNode: (nodeId: string | null) => void;
  setHighlights: (ids: string[]) => void;
  selectPlace: (placeId: string | null) => void;
  focusPlace: (placeId: string | null) => void;
  setFilter: (category: PlaceCategory | null) => void;
  setManualMode: (on: boolean) => void;
  setAvoidStairs: (on: boolean) => void;
  showToast: (toast: { title: string; sub?: string } | null) => void;
  /** Plan a route from the current position to a place. Requires both the
   * user location and the destination; otherwise parks the destination in
   * pendingDestPlaceId and asks for a location. */
  planRoute: (placeId: string, graph?: NavigationGraph) => void;
  /** Set the user's position (long-press or camera) and recalculate the
   * route when a destination is known ("I'm lost" / re-localization). */
  updateLocation: (current: CurrentPosition) => void;
  /** Enter the active-guidance view (23:5) for the planned route. */
  startWalking: () => void;
  /** Discard the displayed route. */
  cancelPreview: () => void;
}

/** Kinds of the level-change edges used by a route path, in order. */
export function transitionKindsFor(
  graph: NavigationGraph,
  path: { x: number; y: number; floor: number }[],
): string[] {
  const kinds: string[] = [];
  const byKey = new Map<string, string>();
  for (const e of graph.edges) {
    if (e.kind === "walk") continue;
    const a = graph.nodes.find((n) => n.id === e.a);
    const b = graph.nodes.find((n) => n.id === e.b);
    if (!a || !b) continue;
    byKey.set(`${a.x},${a.y},${b.x},${b.y}`, e.kind);
    byKey.set(`${b.x},${b.y},${a.x},${a.y}`, e.kind);
  }
  for (let i = 1; i < path.length; i++) {
    if (path[i].floor !== path[i - 1].floor) {
      kinds.push(
        byKey.get(`${path[i - 1].x},${path[i - 1].y},${path[i].x},${path[i].y}`) ?? "lift",
      );
    }
  }
  return kinds;
}

export const useMapStore = create<MapStore>((set, get) => ({
  floor: 1,
  places: [],
  route: null,
  transitionKinds: [],
  // No default position: the map opens showing only the plan and POIs. The
  // user sets their location explicitly (long-press or camera).
  current: null,
  currentNodeId: null,
  highlightIds: [],
  selectedPlaceId: null,
  focusPlaceId: null,
  walkedIndex: 0,
  navDestPlaceId: null,
  pendingDestPlaceId: null,
  navigating: false,
  avoidStairs: false,
  manualMode: false,
  filterCategory: null,
  toast: null,

  setFloor: (floor) => set({ floor }),
  setPlaces: (places) => set({ places }),
  setRoute: (route, transitionKinds = []) =>
    set({ route, transitionKinds, walkedIndex: 0 }),
  setCurrent: (current) => set({ current }),
  setCurrentNode: (currentNodeId) => set({ currentNodeId }),
  setHighlights: (highlightIds) => set({ highlightIds }),
  selectPlace: (selectedPlaceId) => set({ selectedPlaceId }),
  focusPlace: (focusPlaceId) => set({ focusPlaceId }),
  setFilter: (filterCategory) => {
    const { places } = get();
    set({
      filterCategory,
      highlightIds: filterCategory
        ? places.filter((p) => p.category === filterCategory).map((p) => p.id)
        : [],
    });
  },
  setManualMode: (manualMode) => set({ manualMode }),
  setAvoidStairs: (avoidStairs) => {
    set({ avoidStairs });
    const destination = get().navDestPlaceId ?? get().pendingDestPlaceId;
    if (destination && get().current) get().planRoute(destination);
  },
  showToast: (toast) => set({ toast }),

  // shared route computation — only when BOTH endpoints are known
  planRoute: (placeId, graph = LOCAL_GRAPH) => {
    const { places, current } = get();
    const dest = places.find((p) => p.id === placeId);
    if (!dest) return;
    if (!current) {
      // Park the destination until the user completes localization.
      set({
        pendingDestPlaceId: placeId,
      });
      return;
    }
    const fromNodeId = nearestNodeId(graph, current, dest.floor);
    const route = findRoute(graph, {
      fromNodeId,
      toNodeId: dest.node_id,
      accessible: get().avoidStairs,
      startPoint: { x: current.x, y: current.y, floor: current.floor },
    });
    if (!route) {
      set({ route: null, navDestPlaceId: null, pendingDestPlaceId: placeId, toast: { title: get().avoidStairs ? "No step-free route found" : "No walkable route found" } });
      return;
    }
    set({
      route,
      transitionKinds: transitionKindsFor(graph, route.path),
      walkedIndex: 0,
      navDestPlaceId: placeId,
      pendingDestPlaceId: null,
      manualMode: false,
      // a recalibration (updateLocation while navigating) stays in the
      // active-guidance view; a fresh plan opens the route card
      navigating: get().navigating,
      selectedPlaceId: placeId,
      focusPlaceId: placeId,
      toast: null,
    });
  },

  // long-press or camera location update; recalculates a displayed route
  updateLocation: (current) => {
    set({ current, manualMode: false });
    const { pendingDestPlaceId, navDestPlaceId } = get();
    if (pendingDestPlaceId) {
      set({ pendingDestPlaceId: null });
      get().planRoute(pendingDestPlaceId);
    } else if (navDestPlaceId) {
      get().planRoute(navDestPlaceId);
    }
  },

  // 23:5 active guidance — chrome switch only; the route display stays static
  startWalking: () => {
    if (!get().route) return;
    set({ navigating: true });
  },

  cancelPreview: () =>
    set({
      route: null,
      transitionKinds: [],
      walkedIndex: 0,
      navDestPlaceId: null,
      pendingDestPlaceId: null,
      navigating: false,
    }),
}));

function nearestNodeId(
  graph: NavigationGraph,
  at: CurrentPosition,
  destFloor: number,
): string {
  let best = graph.nodes[0];
  let bestD = Infinity;
  for (const n of graph.nodes) {
    // prefer nodes on the user's floor; fall back to any level (lift nodes)
    const d =
      Math.hypot(n.x - at.x, n.y - at.y) + (n.floor === at.floor ? 0 : 500);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best.id;
}

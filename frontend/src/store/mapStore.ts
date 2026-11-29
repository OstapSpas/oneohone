/**
 * Map slice — Frontend 2 owns this store (Frontend 1 owns sessionStore).
 * Holds everything <AirportMap /> renders, the floor selector, filter state
 * and active navigation using the mapped OSM walking network.
 */
import { create } from "zustand";
import type { Place, PlaceCategory, Route } from "../types";
import type { CurrentPosition } from "../features/map/web/bridge";
import { distance, geographicRoute } from "../features/routing/geoRoute";

export interface MapStore {
  floor: number;
  floors: number[];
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
  navigationStartDistance: number | null;
  navigationProgress: number;
  progressDestinationId: string | null;
  avoidStairs: boolean;
  /** True while the user is placing their position on the map. */
  manualMode: boolean;
  filterCategory: PlaceCategory | null;
  toast: { title: string; sub?: string } | null;

  setFloor: (floor: number) => void;
  setFloors: (floors: number[]) => void;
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
  planRoute: (placeId: string) => void;
  /** Set the user's position (manual selection or camera) and recalculate the
   * route when a destination is known ("I'm lost" / re-localization). */
  updateLocation: (current: CurrentPosition) => void;
  clearCurrent: () => void;
  /** Enter the active-guidance view (23:5) for the planned route. */
  startWalking: () => void;
  /** Discard the displayed route. */
  cancelPreview: () => void;
}

export const useMapStore = create<MapStore>((set, get) => ({
  floor: 1,
  floors: [],
  places: [],
  route: null,
  transitionKinds: [],
  // No default position: the map opens showing only the plan and POIs. The
  // user sets their location explicitly (manual selection or camera).
  current: null,
  currentNodeId: null,
  highlightIds: [],
  selectedPlaceId: null,
  focusPlaceId: null,
  walkedIndex: 0,
  navDestPlaceId: null,
  pendingDestPlaceId: null,
  navigating: false,
  navigationStartDistance: null,
  navigationProgress: 0,
  progressDestinationId: null,
  avoidStairs: false,
  manualMode: false,
  filterCategory: null,
  toast: null,

  setFloor: (floor) => set({ floor }),
  setFloors: (floors) => set({ floors }),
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
  planRoute: (placeId) => {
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
    const route = geographicRoute(current, { x: dest.x, y: dest.y, floor: dest.floor }, get().avoidStairs);
    if (!route) {
      set({ route: null, transitionKinds: [], navDestPlaceId: null, pendingDestPlaceId: placeId, toast: { title: "Route unavailable", sub: dest.floor === -999 ? "The destination's floor is not mapped." : "The mapped walking network does not connect these positions." } });
      return;
    }
    set({
      route,
      transitionKinds: route.steps.some((s) => s.includes("lift")) ? ["lift"] : [],
      walkedIndex: 0,
      navDestPlaceId: placeId,
      pendingDestPlaceId: null,
      manualMode: false,
      // a recalibration (updateLocation while navigating) stays in the
      // active-guidance view; a fresh plan opens the route card
      navigating: get().navigating,
      ...(get().navigating && get().progressDestinationId !== placeId ? {
        navigationStartDistance: route.distance_m,
        navigationProgress: 0,
        progressDestinationId: placeId,
      } : {}),
      selectedPlaceId: placeId,
      focusPlaceId: placeId,
      toast: null,
    });
  },

  // Manual or camera location update; recalculates a displayed route.
  updateLocation: (current) => {
    set({ current, floor: current.floor, manualMode: false });
    const { pendingDestPlaceId, navDestPlaceId } = get();
    if (pendingDestPlaceId) {
      set({ pendingDestPlaceId: null });
      get().planRoute(pendingDestPlaceId);
    } else if (navDestPlaceId) {
      get().planRoute(navDestPlaceId);
    }
    const state = get();
    const destination = state.places.find((p) => p.id === state.progressDestinationId);
    if (state.navigating && state.route && destination && state.navigationStartDistance !== null) {
      const arrived = current.floor === destination.floor && distance(current, { x: destination.x, y: destination.y, floor: destination.floor }) <= 2;
      const progress = arrived ? 100 : state.navigationStartDistance > 0
        ? Math.round(100 * (1 - state.route.distance_m / state.navigationStartDistance)) : 0;
      set({ navigationProgress: Math.max(0, Math.min(100, progress)) });
    }
  },

  clearCurrent: () => {
    const { navDestPlaceId, pendingDestPlaceId } = get();
    set({ current: null, currentNodeId: null, route: null, transitionKinds: [], manualMode: false, pendingDestPlaceId: navDestPlaceId ?? pendingDestPlaceId, navDestPlaceId: null });
  },

  // 23:5 active guidance — chrome switch only; the route display stays static
  startWalking: () => {
    const { route, navDestPlaceId, current, places } = get();
    if (!route || !navDestPlaceId) return;
    const destination = places.find((p) => p.id === navDestPlaceId);
    const arrived = !!current && !!destination && current.floor === destination.floor && distance(current, { x: destination.x, y: destination.y, floor: destination.floor }) <= 2;
    set({ navigating: true, navigationStartDistance: route.distance_m, navigationProgress: arrived ? 100 : 0, progressDestinationId: navDestPlaceId });
  },

  cancelPreview: () =>
    set({
      route: null,
      transitionKinds: [],
      walkedIndex: 0,
      navDestPlaceId: null,
      pendingDestPlaceId: null,
      selectedPlaceId: null,
      focusPlaceId: null,
      navigating: false,
      navigationStartDistance: null,
      navigationProgress: 0,
      progressDestinationId: null,
    }),
}));

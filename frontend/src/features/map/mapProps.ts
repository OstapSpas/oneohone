/**
 * <AirportMap /> props — the Frontend 2 boundary contract. Shared by the
 * native (WebView) and web (iframe) implementations.
 */
import type { Place, Route } from "../../types";
import type { CurrentPosition } from "./web/bridge";

export interface AirportMapProps {
  places: Place[];
  route: Route | null;
  /** Per-transition "lift" | "escalator", aligned with route floor changes. */
  transitionKinds: string[];
  /** Index of the last walked point in route.path (walked cord turns gray). */
  walkedIndex: number;
  /** You-marker position; null hides it. */
  current: CurrentPosition | null;
  currentNodeId: string | null;
  highlightIds: string[];
  selectedPlaceId: string | null;
  focusPlaceId: string | null;
  floor: number;
  manualMode: boolean;
  navigating: boolean;
  filterCategory: import('../../types').PlaceCategory | null;
  onSelectPlace: (placeId: string | null) => void;
  onClearCurrent: () => void;
  /** Front 1 may handle externally supplied localization candidates. */
  onSelectCandidate?: (nodeId: string) => void;
  /** Confirm an explicitly requested manual position. */
  onLongPressMap: (at: { x: number; y: number; floor: number }) => void;
  /** Dim non-selected markers (route active or place sheet open) — §4. */
  dimOthers?: boolean;
}

/**
 * RN ⇄ WebView bridge protocol for <AirportMap />.
 * RN → WebView messages mutate map state; WebView → RN messages are user
 * intents. Coordinate space everywhere: design-frame pixels (390 × 844 per
 * plan, origin top-left), x/y as in Place.x/y.
 */

import type { Place, Route } from "../../../types";

/** Position of the user on the plan. */
export interface CurrentPosition {
  x: number;
  y: number;
  floor: number;
}

export type MapToWebMessage =
  | { type: "setPlaces"; places: Place[] }
  | { type: "setRoute"; route: Route | null; transitionKinds?: string[] }
  | { type: "setCurrent"; current: CurrentPosition | null }
  /** Node id the user is currently at (drives walked-cord split). */
  | { type: "setCurrentNode"; nodeId: string | null }
  /** Index of the last walked point in route.path (walked cord turns gray). */
  | { type: "setWalkedIndex"; index: number }
  /** Non-empty → all other places render dimmed. */
  | { type: "highlight"; ids: string[] }
  | { type: "select"; placeId: string | null; dimOthers?: boolean }
  /** Pan/zoom the viewport to a place. */
  | { type: "focus"; placeId: string }
  | { type: "setFloor"; floor: number }
  | { type: "setManualMode"; enabled: boolean };

export type WebToMapMessage =
  | { type: "selectPlace"; placeId: string | null }
  | /** Tap to confirm an explicitly requested manual position. */ {
      type: "tapMap";
      x: number;
      y: number;
      floor: number;
    };

/** Screen-safe wrapper sent over the WebView channel. */
export interface BridgeEnvelope {
  __budmap: true;
  msg: MapToWebMessage | WebToMapMessage;
}

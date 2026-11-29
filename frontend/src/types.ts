/**
 * Shared API contract — Frontend 1 + Frontend 2.
 * Mirrors README (1).md §6 exactly. Backend mirrors this in
 * backend/app/models/schemas.py (Place/Route still pending there).
 */

export type Confidence = "high" | "medium" | "low";

export interface Ticket {
  passenger_name: string;
  pnr: string;
  flight_iata: string;
  airline_iata: string;
  from: string;
  to: string;
  date: string;
  seat?: string;
  schengen: boolean;
}

export type FlightStatusKind =
  | "scheduled"
  | "boarding"
  | "delayed"
  | "cancelled"
  | "departed";

export interface FlightStatus {
  flight_iata: string;
  status: FlightStatusKind;
  scheduled_dep: string;
  estimated_dep?: string;
  delay_min?: number;
  gate?: string;
  terminal?: string;
  boarding_start?: string;
  distance_km?: number;
  source: string;
  updated_at: string;
}

export type PlaceCategory =
  | "food"
  | "cafe"
  | "toilet"
  | "pharmacy"
  | "gate"
  | "info"
  | "prm_assist"
  | "atm"
  | "shop"
  | "lounge"
  | "seating"
  | "security"
  | "passport"
  | "exit"
  | "luggage_storage"
  | "medical";

/** floor: 0 = arrivals, 1 = departures, 2 = mezzanine */
export interface Place {
  id: string;
  name: string;
  category: PlaceCategory;
  node_id: string;
  x: number; // longitude (legacy field name)
  y: number; // latitude (legacy field name)
  floor: number;
  zone: "landside" | "airside_schengen" | "airside_non_schengen" | "unknown";
  hours?: string;
  accessible?: boolean;
  /** dot-only marker (design hides this label, e.g. the L1 WC dot) */
  labelHidden?: boolean;
  /** draw the label to the left of the dot (edge-of-frame / collision fix) */
  labelSide?: "left";
  source: string; // "OSM" | "bud.hu" | "manual"
}

export interface RoutePathPoint {
  x: number;
  y: number;
  floor: number;
}

export interface Route {
  from_node: string;
  to_node: string;
  path: RoutePathPoint[];
  distance_m: number;
  minutes: number;
  steps: string[];
  estimated?: boolean;
}

export interface ChatActionShowRoute {
  type: "show_route";
  to_place_id: string;
}
export interface ChatActionOpenScreen {
  type: "open_screen";
  screen: "flight" | "disruption" | "map";
}
export interface ChatActionShowPlaces {
  type: "show_places";
  place_ids: string[];
}
export type ChatAction =
  | ChatActionShowRoute
  | ChatActionOpenScreen
  | ChatActionShowPlaces;

export interface ChatSource {
  title: string;
  url?: string;
}

export interface ChatResponse {
  answer: string;
  sources: ChatSource[];
  confidence: Confidence;
  actions: ChatAction[];
}

export interface LocateResponse {
  node_id?: string;
  place_id?: string;
  read_text: string;
  confidence: Confidence;
  lat?: number;
  lon?: number;
  floor?: number;
}

/** Special needs from onboarding (Front 1). "wheelchair" drives accessible routing. */
export type Need = "wheelchair" | "children" | "pet" | "large_baggage";

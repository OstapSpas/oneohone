/**
 * Shared API types — mirror backend/app/models/schemas.py (the API contract).
 * Keep field names identical to the backend JSON.
 */

export type FlightStatusCode = "scheduled" | "boarding" | "delayed" | "cancelled" | "departed";
export type Confidence = "high" | "medium" | "low";

export interface Ticket {
  passenger_name: string;
  pnr: string;
  flight_iata: string;
  airline_iata: string;
  from: string;
  to: string;
  /** YYYY-MM-DD */
  date: string;
  seat?: string | null;
  schengen: boolean;
}

export interface FlightStatus {
  flight_iata: string;
  status: FlightStatusCode;
  /** ISO datetime */
  scheduled_dep: string;
  estimated_dep?: string | null;
  delay_min?: number | null;
  gate?: string | null;
  terminal?: string | null;
  boarding_start?: string | null;
  distance_km?: number | null;
  source: string;
  updated_at: string;
}

// --- Map / places / routes -------------------------------------------

export type PlaceCategory =
  | "food" | "cafe" | "toilet" | "pharmacy" | "gate" | "info" | "prm_assist" | "atm"
  | "shop" | "lounge" | "seating" | "security" | "passport" | "exit"
  | "luggage_storage" | "medical";

export type Zone = "landside" | "airside_schengen" | "airside_non_schengen";

export interface Place {
  id: string;
  name: string;
  category: PlaceCategory;
  node_id: string;
  x: number;
  y: number;
  floor: number;
  zone: Zone;
  hours?: string | null;
  accessible?: boolean | null;
  source: string;
  description?: string | null;
}

export interface PathPoint {
  x: number;
  y: number;
  floor: number;
}

export interface Route {
  from_node: string;
  to_node: string;
  path: PathPoint[];
  distance_m: number;
  minutes: number;
  steps: string[];
  accessible: boolean;
}

export interface Hotel {
  name: string;
  lat: number;
  lon: number;
  distance_km: number;
  url?: string | null;
  address?: string | null;
}

// --- AI ---------------------------------------------------------------

export interface Source {
  title: string;
  url?: string | null;
}

export type Action =
  | { type: "show_route"; to_place_id: string }
  | { type: "open_screen"; screen: "flight" | "disruption" | "map" }
  | { type: "show_places"; place_ids: string[] };

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  message: string;
  lang?: string;
  ticket?: Ticket | null;
  flight?: FlightStatus | null;
  location_node?: string | null;
  needs?: string[];
  history?: ChatMessage[];
}

export interface ChatResponse {
  answer: string;
  sources: Source[];
  confidence: Confidence;
  actions: Action[];
}

export interface LocateResponse {
  node_id?: string | null;
  place_id?: string | null;
  read_text: string;
  confidence: Confidence;
}

export interface RightsResponse {
  summary: string;
  compensation_eur?: number | null;
  care: string[];
  conditions: string[];
  sources: Source[];
}

export interface ComplaintRequest {
  ticket: Ticket;
  flight: FlightStatus;
  lang?: string;
  details?: string | null;
}

export interface ComplaintResponse {
  subject: string;
  body: string;
  to_email?: string | null;
}

// --- Frontend-only ----------------------------------------------------

/** A chat message as shown in the UI (assistant replies keep sources/actions). */
export interface UiChatMessage extends ChatMessage {
  id: string;
  sources?: Source[];
  confidence?: Confidence;
  actions?: Action[];
}

/** Passenger needs picked during onboarding; sent to /api/chat as `needs`. */
export type Need = "wheelchair" | "kids" | "pets" | "medical" | "first_time";

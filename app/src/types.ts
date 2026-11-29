export type FlightStatusCode =
  | "scheduled" | "boarding" | "delayed" | "cancelled" | "departed"
  | "Unknown" | "Expected" | "CheckIn" | "Boarding" | "GateClosed" | "Delayed" | "Canceled" | "CanceledUncertain"
  | "Departed" | "EnRoute" | "Approaching" | "Landed" | "Arrived" | "Diverted";
export type Confidence = "high" | "medium" | "low";

export interface Ticket {
  passenger_name: string;
  pnr: string;
  flight_iata: string;
  airline_iata: string;
  from: string;
  to: string;
  date: string;
  seat?: string | null;
  schengen: boolean;
}

export interface FlightStatus {
  flight_iata: string;
  status: FlightStatusCode;
  scheduled_dep: string;
  estimated_dep?: string | null;
  actual_dep?: string | null;
  scheduled_arr?: string | null;
  estimated_arr?: string | null;
  delay_min?: number | null;
  gate?: string | null;
  terminal?: string | null;
  boarding_start?: string | null;
  distance_km?: number | null;
  source: string;
  updated_at: string;
  origin?: string | null;
  destination?: string | null;
  schengen?: boolean | null;
  origin_city?: string | null;
  destination_city?: string | null;
  airline_name?: string | null;
}

export type PlaceCategory =
  | "food" | "cafe" | "toilet" | "pharmacy" | "gate" | "info" | "prm_assist" | "atm"
  | "shop" | "lounge" | "seating" | "security" | "passport" | "exit"
  | "luggage_storage" | "medical" | "kids" | "charge" | "bakery";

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
  image_url?: string | null;
  image_credit?: string | null;
  walk_minutes?: number | null;
  on_route_to_gate?: boolean | null;
  price_level?: 1 | 2 | 3 | null;
  note?: string | null;
  lat?: number | null;
  lon?: number | null;
  map_place_id?: string | null;
  aliases?: string[] | null;
}

export interface PathPoint {
  x?: number;
  y?: number;
  lat?: number;
  lon?: number;
  floor: number;
}

export interface RouteExit {
  node_id: string;
  lat: number;
  lon: number;
  floor: number;
}

export interface RouteLocation {
  lat: number;
  lon: number;
  floor: number;
}

export interface Route {
  airport?: string;
  exit?: RouteExit | null;
  origin?: RouteLocation;
  destination?: RouteLocation & { id: string };
  from_node: string;
  to_node: string;
  path: PathPoint[];
  distance_m: number;
  minutes: number;
  steps: string[];
  accessible: boolean;
  inferred_edges_used?: number;
}

export interface Hotel {
  name: string;
  lat: number;
  lon: number;
  distance_km: number;
  url?: string | null;
  address?: string | null;
}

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
  airport?: string | null;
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
  lat?: number | null;
  lon?: number | null;
  floor?: number | null;
}

export type MapSpotKind = "gate" | "place" | "landmark";

export interface MapSpot {
  node_id: string;
  place_id: string | null;
  name: string;
  kind: MapSpotKind;
  lat: number;
  lon: number;
  floor: number;
}

export interface MapLocateResponse {
  airport: string;
  position: MapSpot | null;
  confidence: Confidence;
  read_text: string;
  reason: string;
  candidates: MapSpot[];
  route?: Route | null;
}

export interface MapNode {
  node_id: string;
  lat: number;
  lon: number;
  floor: number;
}

export interface AirportNode {
  id: string;
  lat: number;
  lon: number;
  floor: number;
  zone?: Zone | null;
}

export interface DetectedAirport {
  iata: string;
  name: string;
  city?: string | null;
  country?: string | null;
  schengen?: boolean | null;
  has_map: boolean;
  timezone?: string | null;
  geofence_radius_m: number;
}

export interface AirportsResponse {
  airports: DetectedAirport[];
}

export interface MapBuildStatus {
  iata: string;
  status: string;
}

export interface TransitStop {
  name: string;
  lat: number;
  lon: number;
  distance_km: number;
  next_departures: string[];
}

export interface TransitOption {
  mode: "bus" | "taxi";
  title: string;
  description: string;
  price_huf?: number | null;
  duration_min?: number | null;
  nearest_stop?: TransitStop | null;
  url?: string | null;
}

export interface TransitResponse {
  options: TransitOption[];
  updated_at: string;
}

export interface DetectResponse {
  airport: DetectedAirport | null;
  at_airport: boolean;
  distance_m: number | null;
  map_build?: MapBuildStatus | null;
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

export interface UiChatMessage extends ChatMessage {
  id: string;
  sources?: Source[];
  confidence?: Confidence;
  actions?: Action[];
}

export type Need = "wheelchair" | "kids" | "pet" | "luggage";

export type DestinationType = "place" | "gate" | "exit";

export interface NavDestination {
  type: DestinationType;
  id?: string;
}

export type PositionSource = "photo" | "tap" | "candidate";

export interface NavPosition {
  nodeId: string;
  lat: number;
  lon: number;
  floor: number;
  source: PositionSource;
  at: number;
}

export interface NavigationState {
  airport: string;
  destination: NavDestination | null;
  position: NavPosition | null;
  route: Route | null;
}

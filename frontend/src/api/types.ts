/**
 * Типи контракту API — дзеркало backend/app/models/schemas.py.
 * Тримаємо в одному файлі, щоб розбіжності було видно одразу.
 */

export type Zone = 'landside' | 'airside_schengen' | 'airside_non_schengen';

export type FlightStateValue =
  | 'scheduled'
  | 'boarding'
  | 'delayed'
  | 'cancelled'
  | 'departed';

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
  status: FlightStateValue;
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

export interface Place {
  id: string;
  name: string;
  category: string;
  node_id: string;
  x: number;
  y: number;
  floor: number;
  zone: Zone;
  hours?: string | null;
  accessible?: boolean | null;
  source: string;
  description?: string | null;
  lat?: number | null;
  lon?: number | null;
  osm_id?: number | null;
}

export interface PathPoint {
  x: number;
  y: number;
  floor: number;
}

export interface RouteResult {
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

export interface TransitStop {
  name: string;
  lat: number;
  lon: number;
  distance_km: number;
  next_departures: string[];
}

export interface TransitOption {
  mode: 'bus' | 'taxi';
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

export interface Source {
  title: string;
  url?: string | null;
}

export type ChatAction =
  | { type: 'show_route'; to_place_id: string }
  | { type: 'open_screen'; screen: 'flight' | 'disruption' | 'map' }
  | { type: 'show_places'; place_ids: string[] };

export type Confidence = 'high' | 'medium' | 'low';

export interface ChatMessage {
  role: 'user' | 'assistant';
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
  actions: ChatAction[];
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

export interface ComplaintResponse {
  subject: string;
  body: string;
  to_email?: string | null;
}

export interface HealthResponse {
  status: string;
  mode: string;
  places: number;
  nodes: number;
  edges: number;
}

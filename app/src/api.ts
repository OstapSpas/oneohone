import chatMock from "@/mocks/chat.json";
import complaintMock from "@/mocks/complaint.json";
import flightCancelledMock from "@/mocks/flight-cancelled.json";
import flightDelayedMock from "@/mocks/flight-delayed.json";
import flightMock from "@/mocks/flight.json";
import hotelsMock from "@/mocks/hotels.json";
import locateMock from "@/mocks/locate.json";
import placesMock from "@/mocks/places.json";
import rightsMock from "@/mocks/rights.json";
import routeMock from "@/mocks/route.json";
import ticketMock from "@/mocks/ticket.json";
import type {
  ChatRequest,
  ChatResponse,
  ComplaintRequest,
  ComplaintResponse,
  FlightStatus,
  Hotel,
  LocateResponse,
  Place,
  PlaceCategory,
  RightsResponse,
  Route,
  Ticket,
} from "@/types";

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === "true";

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000";

const MOCK_DELAY_MS = 400;

export type MockFlightScenario = "scheduled" | "delayed" | "cancelled";

let mockFlightScenario: MockFlightScenario = "scheduled";

export function setMockFlightScenario(scenario: MockFlightScenario) {
  mockFlightScenario = scenario;
}

export interface UploadFile {
  uri: string;
  name: string;
  type: string;
}

type QueryParams = Record<string, string | number | boolean | undefined>;

function waitAndReturn<T>(value: T): Promise<T> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(value), MOCK_DELAY_MS);
  });
}

function buildUrl(path: string, params?: QueryParams): string {
  const query: string[] = [];
  if (params) {
    for (const key of Object.keys(params)) {
      const value = params[key];
      if (value !== undefined) {
        query.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
      }
    }
  }
  if (query.length === 0) {
    return API_URL + path;
  }
  return API_URL + path + "?" + query.join("&");
}

async function getJson<T>(path: string, params?: QueryParams): Promise<T> {
  const response = await fetch(buildUrl(path, params));
  if (!response.ok) {
    throw new Error(`GET ${path} failed: ${response.status}`);
  }
  return response.json();
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(buildUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`POST ${path} failed: ${response.status}`);
  }
  return response.json();
}

async function postFile<T>(path: string, file: UploadFile): Promise<T> {
  const form = new FormData();
  form.append("file", file as unknown as Blob);
  const response = await fetch(buildUrl(path), { method: "POST", body: form });
  if (!response.ok) {
    throw new Error(`POST ${path} failed: ${response.status}`);
  }
  return response.json();
}

function getMockFlight(): FlightStatus {
  if (mockFlightScenario === "delayed") {
    return flightDelayedMock as FlightStatus;
  }
  if (mockFlightScenario === "cancelled") {
    return flightCancelledMock as FlightStatus;
  }
  return flightMock as FlightStatus;
}

function getMockChatReply(message: string): ChatResponse {
  const text = message.toLowerCase();
  for (const reply of chatMock.replies) {
    const matches = reply.keywords.some((keyword) => text.includes(keyword));
    if (matches) {
      return reply.response as ChatResponse;
    }
  }
  return chatMock.fallback as ChatResponse;
}

export function parseTicketFile(file: UploadFile): Promise<Ticket> {
  if (USE_MOCKS) {
    return waitAndReturn(ticketMock as Ticket);
  }
  return postFile("/api/ticket/parse", file);
}

export function parseTicketRaw(raw: string): Promise<Ticket> {
  if (USE_MOCKS) {
    return waitAndReturn(ticketMock as Ticket);
  }
  return postJson("/api/ticket/parse-raw", { raw });
}

export function getFlight(flightIata: string, date?: string): Promise<FlightStatus> {
  if (USE_MOCKS) {
    return waitAndReturn(getMockFlight());
  }
  return getJson(`/api/flight/${encodeURIComponent(flightIata)}`, { date });
}

export function getPlaces(category?: PlaceCategory): Promise<Place[]> {
  if (USE_MOCKS) {
    const places = placesMock as Place[];
    const filtered = category ? places.filter((place) => place.category === category) : places;
    return waitAndReturn(filtered);
  }
  return getJson("/api/places", { category });
}

function getMockRoute(to: string): Route {
  const route = routeMock as Route;
  const places = placesMock as Place[];
  const target = places.find((place) => place.id === to || place.node_id === to);
  if (!target) {
    return route;
  }
  const start = route.path[0];
  const distance = Math.hypot(target.x - start.x, target.y - start.y);
  const minutes = Math.max(1, Math.round(distance / 60));
  return {
    ...route,
    to_node: target.node_id,
    distance_m: Math.round(distance * 1.2),
    minutes,
    steps: [`Walk to ${target.name}`],
  };
}

export function getRoute(from: string, to: string, accessible = false): Promise<Route> {
  if (USE_MOCKS) {
    return waitAndReturn(getMockRoute(to));
  }
  return getJson("/api/route", { from, to, accessible });
}

// ---------------------------------------------------------------- карта 2.5D
// Контракт пакета аеропорту — див. backend/app/routers/airport.py (map-2.5d.md §A4).

export interface AirportInfo {
  iata: string;
  name: string;
  center: [number, number]; // [lon, lat]
  zoom: number;
  bearing?: number;
  default_floor: number;
  attribution?: string;
  license?: string;
}

export function getAirportInfo(airport = "BUD"): Promise<AirportInfo> {
  if (USE_MOCKS) {
    return waitAndReturn({
      iata: airport,
      name: "Budapest Ferenc Liszt International Airport",
      center: [19.260569, 47.433118],
      zoom: 16.6,
      default_floor: 1,
    });
  }
  return getJson(`/api/airport/${airport}/config`);
}

export function getAirportPlaces(airport = "BUD", floor?: number): Promise<Place[]> {
  if (USE_MOCKS) {
    return getPlaces();
  }
  return getJson<{ places: Place[] }>(`/api/airport/${airport}/places`, { floor }).then(
    (payload) => payload.places,
  );
}

export function getAirportRoute(
  from: string,
  to: string,
  accessible = false,
  airport = "BUD",
): Promise<Route> {
  if (USE_MOCKS) {
    return waitAndReturn(getMockRoute(to));
  }
  return getJson(`/api/airport/${airport}/route`, { src: from, dst: to, accessible });
}

export interface NearestNode {
  node_id: string;
  lat: number;
  lon: number;
  floor: number;
  distance_m: number;
}

export function getNearestNode(
  lat: number,
  lon: number,
  floor?: number,
  airport = "BUD",
): Promise<NearestNode> {
  if (USE_MOCKS) {
    return waitAndReturn({ node_id: "skycourt", lat, lon, floor: floor ?? 1, distance_m: 0 });
  }
  return getJson(`/api/airport/${airport}/nearest`, { lat, lon, floor });
}

export function getHotels(maxKm = 10, limit = 5): Promise<Hotel[]> {
  if (USE_MOCKS) {
    return waitAndReturn(hotelsMock as Hotel[]);
  }
  return getJson("/api/hotels", { max_km: maxKm, limit });
}

export function sendChat(request: ChatRequest): Promise<ChatResponse> {
  if (USE_MOCKS) {
    return waitAndReturn(getMockChatReply(request.message));
  }
  return postJson("/api/chat", request);
}

export function locate(photo: UploadFile): Promise<LocateResponse> {
  if (USE_MOCKS) {
    return waitAndReturn(locateMock as LocateResponse);
  }
  return postFile("/api/locate", photo);
}

export function getRights(flightIata: string): Promise<RightsResponse> {
  if (USE_MOCKS) {
    return waitAndReturn(rightsMock as RightsResponse);
  }
  return getJson("/api/rights", { flight_iata: flightIata });
}

export function writeComplaint(request: ComplaintRequest): Promise<ComplaintResponse> {
  if (USE_MOCKS) {
    return waitAndReturn(complaintMock as ComplaintResponse);
  }
  return postJson("/api/complaint", request);
}

// Schengen comes from the backend (destination airport). Older backends don't send it:
// then the pier tells us — Pier A gates are Schengen, Pier B gates need passport control.
export function isSchengenFlight(flight: FlightStatus): boolean {
  if (typeof flight.schengen === "boolean") {
    return flight.schengen;
  }
  return !(flight.gate ?? "").toUpperCase().startsWith("B");
}

export function findTicketByFlightNumber(flightIata: string): Promise<Ticket> {
  if (USE_MOCKS) {
    return waitAndReturn(ticketMock as Ticket);
  }
  return getFlight(flightIata).then((flight) => {
    if (!flight.destination) {
      throw new Error("Flight found, but the route is unknown. Scan or upload your boarding pass instead.");
    }

    const ticket: Ticket = {
      passenger_name: "",
      pnr: "",
      flight_iata: flight.flight_iata,
      airline_iata: flight.flight_iata.slice(0, 2),
      from: "BUD",
      to: flight.destination,
      date: flight.scheduled_dep.slice(0, 10),
      seat: null,
      schengen: isSchengenFlight(flight),
    };
    return ticket;
  });
}

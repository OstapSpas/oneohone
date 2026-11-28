/**
 * Single API client for the app. Every screen talks to the backend through here.
 *
 * USE_MOCKS = true → answers come from src/mocks (no backend needed).
 * Set EXPO_PUBLIC_USE_MOCKS=false and EXPO_PUBLIC_API_URL=http://<host>:8000 to hit FastAPI.
 */
import * as mocks from "@/mocks";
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

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS !== "false";
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

const MOCK_LATENCY_MS = 400;
const mock = <T>(value: T | (() => T)): Promise<T> =>
  new Promise((resolve) =>
    setTimeout(() => resolve(typeof value === "function" ? (value as () => T)() : value), MOCK_LATENCY_MS),
  );

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

async function request<T>(path: string, init: RequestInit = {}, query?: Query): Promise<T> {
  const qs = query
    ? "?" +
      Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join("&")
    : "";
  const res = await fetch(`${API_URL}${path}${qs}`, init);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ApiError(res.status, text || res.statusText);
  }
  return (await res.json()) as T;
}

const postJson = <T>(path: string, body: unknown) =>
  request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** A local file picked by camera / image picker / document picker. */
export interface UploadFile {
  uri: string;
  name: string;
  type: string;
}

const postFile = <T>(path: string, file: UploadFile) => {
  const form = new FormData();
  // React Native's FormData accepts { uri, name, type } objects.
  form.append("file", file as unknown as Blob);
  return request<T>(path, { method: "POST", body: form });
};

export const api = {
  // --- Ticket ---
  parseTicketFile: (file: UploadFile): Promise<Ticket> =>
    USE_MOCKS ? mock(mocks.mockTicket) : postFile("/api/ticket/parse", file),

  parseTicketRaw: (raw: string): Promise<Ticket> =>
    USE_MOCKS ? mock(mocks.mockTicket) : postJson("/api/ticket/parse-raw", { raw }),

  // --- Flight ---
  getFlight: (iata: string, date?: string): Promise<FlightStatus> =>
    USE_MOCKS
      ? mock(mocks.mockFlight)
      : request(`/api/flight/${encodeURIComponent(iata)}`, {}, { date }),

  // --- Places / map ---
  getPlaces: (params: { category?: PlaceCategory; zone?: string; near_node?: string; open_now?: boolean } = {}): Promise<Place[]> =>
    USE_MOCKS
      ? mock(() => mocks.mockPlaces.filter((p) => !params.category || p.category === params.category))
      : request("/api/places", {}, params),

  getPlace: (id: string): Promise<Place> =>
    USE_MOCKS
      ? mock(() => mocks.mockPlaces.find((p) => p.id === id) ?? mocks.mockPlaces[0])
      : request(`/api/places/${encodeURIComponent(id)}`),

  getRoute: (from: string, to: string, accessible = false): Promise<Route> =>
    USE_MOCKS ? mock(() => mocks.mockRoute(to)) : request("/api/route", {}, { from, to, accessible }),

  getHotels: (max_km = 10, limit = 5): Promise<Hotel[]> =>
    USE_MOCKS ? mock(() => mocks.mockHotels.slice(0, limit)) : request("/api/hotels", {}, { max_km, limit }),

  // --- AI ---
  chat: (req: ChatRequest): Promise<ChatResponse> =>
    USE_MOCKS ? mock(() => mocks.mockChat(req)) : postJson("/api/chat", req),

  locate: (photo: UploadFile): Promise<LocateResponse> =>
    USE_MOCKS ? mock(mocks.mockLocate) : postFile("/api/locate", photo),

  getRights: (flight_iata: string): Promise<RightsResponse> =>
    USE_MOCKS ? mock(mocks.mockRights) : request("/api/rights", {}, { flight_iata }),

  complaint: (req: ComplaintRequest): Promise<ComplaintResponse> =>
    USE_MOCKS ? mock(() => mocks.mockComplaint(req)) : postJson("/api/complaint", req),
};

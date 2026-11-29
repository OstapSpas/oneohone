import airportsMock from "@/mocks/airports.json";
import chatMock from "@/mocks/chat.json";
import flightMock from "@/mocks/flight.json";
import hotelsMock from "@/mocks/hotels.json";
import locateMock from "@/mocks/locate.json";
import placesMock from "@/mocks/places.json";
import rightsMock from "@/mocks/rights.json";
import routeMock from "@/mocks/route.json";
import ticketMock from "@/mocks/ticket.json";
import walkMinutesMock from "@/mocks/walkMinutes.json";
import { Platform } from "react-native";

import {
  cityName,
  compensationForDistance,
  flightAirline,
  flightNumber,
  localIsoDate,
  longDate,
  minutesBetween,
  shortDate,
  shortDuration,
} from "@/format";
import type { Lang } from "@/i18n/translate";
import type {
  AirportNode,
  AirportsResponse,
  ChatRequest,
  ChatResponse,
  ComplaintRequest,
  ComplaintResponse,
  DetectedAirport,
  DetectResponse,
  FlightStatus,
  Hotel,
  LocateResponse,
  MapLocateResponse,
  MapNode,
  Place,
  PlaceCategory,
  RightsResponse,
  Route,
  RouteLocation,
  Ticket,
  TransitResponse,
} from "@/types";

export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS !== "false";

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000";

const MOCK_DELAY_MS = 400;
const MOCK_BOARDING_IN_MIN = 80;
const MOCK_GATE_BOARDING_IN_MIN = 25;
const MINUTE_MS = 60000;

let mockBoardingAt = Date.now() + MOCK_BOARDING_IN_MIN * MINUTE_MS;
let mockGatePhase = false;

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

const SERVER_UNREACHABLE = "SERVER_UNREACHABLE";

export function isServerUnreachable(error: unknown): boolean {
  return error instanceof Error && error.message === SERVER_UNREACHABLE;
}

class HttpRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function isFlightLookupUnavailable(error: unknown): boolean {
  return error instanceof HttpRequestError && error.status === 503;
}

async function request(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error(SERVER_UNREACHABLE);
  }
}

async function getJson<T>(path: string, params?: QueryParams): Promise<T> {
  const response = await request(buildUrl(path, params));
  if (!response.ok) {
    throw new HttpRequestError(`GET ${path} failed: ${response.status}`, response.status);
  }
  return response.json();
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await request(buildUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`POST ${path} failed: ${response.status}`);
  }
  return response.json();
}

async function deleteJson<T>(path: string): Promise<T> {
  const response = await request(buildUrl(path), { method: "DELETE" });
  if (!response.ok) {
    throw new Error(`DELETE ${path} failed: ${response.status}`);
  }
  return response.json();
}

async function appendFile(form: FormData, file: UploadFile) {
  if (Platform.OS === "web") {
    const fileResponse = await fetch(file.uri);
    const blob = await fileResponse.blob();
    form.append("file", blob, file.name);
    return;
  }
  form.append("file", file as unknown as Blob);
}

async function postFile<T>(path: string, file: UploadFile, params?: QueryParams): Promise<T> {
  const form = new FormData();
  await appendFile(form, file);
  const response = await request(buildUrl(path, params), { method: "POST", body: form });
  if (!response.ok) {
    throw new Error(`POST ${path} failed: ${response.status}`);
  }
  return response.json();
}

export function toggleMockGatePhase(): number {
  mockGatePhase = !mockGatePhase;
  const minutes = mockGatePhase ? MOCK_GATE_BOARDING_IN_MIN : MOCK_BOARDING_IN_MIN;
  mockBoardingAt = Date.now() + minutes * MINUTE_MS;
  return minutes;
}

const DEMO_BOARDING_BEFORE_DEPARTURE_MIN = 40;

export function setDemoBoardingIn(flightIata: string, minutes: number): Promise<unknown> {
  if (USE_MOCKS) {
    return Promise.resolve(null);
  }
  const departureAt = Date.now() + (minutes + DEMO_BOARDING_BEFORE_DEPARTURE_MIN) * MINUTE_MS;
  return postJson("/api/demo/flight", {
    flight_iata: flightIata,
    status: "scheduled",
    scheduled_dep: localIsoDate(departureAt),
  });
}

const MOCK_BOARDING_TO_DEPARTURE_MIN = minutesBetween(flightMock.boarding_start, flightMock.scheduled_dep) ?? 0;
const MOCK_FLIGHT_LENGTH_MIN = minutesBetween(flightMock.scheduled_dep, flightMock.scheduled_arr) ?? 0;
const DEPARTED_DEMO_FLIGHT = "W60000";
const DEPARTED_DEMO_MINUTES_AGO = 10;

function buildMockFlight(flightIata: string, boardingAt: number): FlightStatus {
  const flight = flightMock as FlightStatus;
  const departureAt = boardingAt + MOCK_BOARDING_TO_DEPARTURE_MIN * MINUTE_MS;
  const arrivalAt = departureAt + MOCK_FLIGHT_LENGTH_MIN * MINUTE_MS;
  return {
    ...flight,
    flight_iata: flightIata,
    boarding_start: localIsoDate(boardingAt),
    scheduled_dep: localIsoDate(departureAt),
    estimated_dep: localIsoDate(departureAt),
    scheduled_arr: localIsoDate(arrivalAt),
    estimated_arr: localIsoDate(arrivalAt),
    updated_at: new Date().toISOString(),
  };
}

function getMockDepartedFlight(flightIata: string): FlightStatus {
  const departedAt = Date.now() - DEPARTED_DEMO_MINUTES_AGO * MINUTE_MS;
  const boardingAt = departedAt - MOCK_BOARDING_TO_DEPARTURE_MIN * MINUTE_MS;
  const flight = buildMockFlight(flightIata, boardingAt);
  return { ...flight, status: "Departed", actual_dep: flight.scheduled_dep };
}

function getMockFlight(flightIata: string): FlightStatus {
  if (flightIata === DEPARTED_DEMO_FLIGHT) {
    return getMockDepartedFlight(flightIata);
  }
  return buildMockFlight(flightIata, mockBoardingAt);
}

function disruptionSentence(flight: FlightStatus): string {
  if (flight.status === "cancelled") {
    return "was cancelled on the day of departure";
  }
  const delay = shortDuration(flight.delay_min ?? 0);
  return `was delayed by ${delay}`;
}

function getMockComplaint(request: ComplaintRequest): ComplaintResponse {
  const { ticket, flight } = request;
  const airline = flightAirline(ticket, flight);
  const number = flightNumber(ticket.flight_iata);
  const date = longDate(ticket.date, "en");
  const amount = compensationForDistance(flight.distance_km);
  const compensationText = amount ? `compensation of EUR ${amount}` : "compensation";
  const from = `${cityName(ticket.from)} (${ticket.from})`;
  const to = `${cityName(ticket.to)} (${ticket.to})`;
  const body = [
    `Dear ${airline} Customer Relations,`,
    "",
    `My flight ${number} from ${from} to ${to} on ${date}, booking [PNR], ${disruptionSentence(flight)}.`,
    "",
    `Under Regulation (EC) No 261/2004, Articles 5 and 7, I request ${compensationText}, and reimbursement of my meal and hotel costs under Article 9 (receipts attached).`,
    "",
    "Please reply within 14 days.",
    "",
    "Kind regards,",
    "[Full name]",
  ].join("\n");
  return {
    subject: `Compensation claim under EC 261/2004 — flight ${number}, ${shortDate(ticket.date, "en")} ${ticket.date.slice(0, 4)}`,
    body,
    to_email: null,
  };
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

export interface FlightRoute {
  from?: string;
  to?: string;
}

export function getFlight(flightIata: string, date?: string, route?: FlightRoute): Promise<FlightStatus> {
  if (USE_MOCKS) {
    return waitAndReturn(getMockFlight(flightIata));
  }
  return getJson(`/api/flight/${encodeURIComponent(flightIata)}`, {
    date,
    from: route?.from || undefined,
    to: route?.to || undefined,
  });
}

export interface WalkingOptions {
  from: string;
  gate?: string | null;
  accessible?: boolean;
}

export function getPlaces(category?: PlaceCategory, walking?: WalkingOptions): Promise<Place[]> {
  if (USE_MOCKS) {
    const places = placesMock as Place[];
    const filtered = category ? places.filter((place) => place.category === category) : places;
    return waitAndReturn(filtered);
  }
  return getJson("/api/places", {
    category,
    from: walking?.from,
    gate: walking?.gate || undefined,
    accessible: walking ? walking.accessible === true : undefined,
  });
}

function mockWalkMinutes(place: Place, distance: number): number {
  const knownMinutes: Record<string, number> = walkMinutesMock;
  const minutes = knownMinutes[place.id];
  if (minutes !== undefined) {
    return minutes;
  }
  if (place.walk_minutes) {
    return place.walk_minutes;
  }
  return Math.max(1, Math.round(distance / 60));
}

function getMockRoute(to: string): Route {
  const route = routeMock as Route;
  const places = placesMock as Place[];
  const target = places.find((place) => place.id === to || place.node_id === to);
  if (!target) {
    return route;
  }
  const start = route.path[0];
  const distance = Math.hypot(target.x - (start.x ?? 0), target.y - (start.y ?? 0));
  const minutes = mockWalkMinutes(target, distance);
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

export function getTransit(lat: number, lon: number): Promise<TransitResponse> {
  return getJson("/api/transit", { lat, lon });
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

export function getRights(flightIata: string, ticket?: Ticket | null, lang?: string): Promise<RightsResponse> {
  if (USE_MOCKS) {
    return waitAndReturn(rightsMock as RightsResponse);
  }
  return getJson("/api/rights", {
    flight_iata: flightIata,
    date: ticket?.date || undefined,
    from_iata: ticket?.from || undefined,
    to_iata: ticket?.to || undefined,
    lang: lang || undefined,
  });
}

export function writeComplaint(request: ComplaintRequest): Promise<ComplaintResponse> {
  if (USE_MOCKS) {
    return waitAndReturn(getMockComplaint(request));
  }
  return postJson("/api/complaint", request);
}

const DEMO_DELAY_MIN = 145;

export function setDemoFlightStatus(flightIata: string, state: "on_time" | "delayed" | "cancelled" | "missed"): Promise<unknown> {
  if (USE_MOCKS) {
    return Promise.resolve(null);
  }
  const path = `/api/demo/flight/${encodeURIComponent(flightIata)}`;
  if (state === "on_time") {
    return deleteJson(path);
  }
  if (state === "delayed") {
    return postJson("/api/demo/flight", { flight_iata: flightIata, status: "delayed", delay_min: DEMO_DELAY_MIN });
  }
  if (state === "cancelled") {
    return postJson("/api/demo/flight", { flight_iata: flightIata, status: "cancelled" });
  }
  return postJson("/api/demo/flight", { flight_iata: flightIata, status: "departed" });
}

export function findTicketByFlightNumber(flightIata: string): Promise<Ticket> {
  if (USE_MOCKS) {
    const ticket: Ticket = { ...(ticketMock as Ticket), passenger_name: "", flight_iata: flightIata, airline_iata: flightIata.slice(0, 2) };
    return waitAndReturn(ticket);
  }
  return getFlight(flightIata).then((flight) => {
    if (!flight.origin || !flight.destination) {
      throw new Error("Flight route is missing from the provider response.");
    }
    const ticket: Ticket = {
      passenger_name: "",
      pnr: "",
      flight_iata: flight.flight_iata,
      airline_iata: flight.flight_iata.slice(0, 2),
      from: flight.origin,
      to: flight.destination,
      date: flight.scheduled_dep.slice(0, 10),
      seat: null,
      schengen: flight.schengen ?? true,
    };
    return ticket;
  });
}

export const AIRPORT = "BUD";

export function airportMapUrl(airport = AIRPORT): string {
  return `${API_URL}/map/?airport=${airport}`;
}

interface AirportPlacesResponse {
  places: Place[];
}

export async function getAirportPlaces(airport = AIRPORT): Promise<Place[]> {
  const response = await getJson<AirportPlacesResponse>(`/api/airport/${airport}/places`);
  return response.places;
}

function routeOriginParams(origin?: RouteLocation): QueryParams {
  return { start_lat: origin?.lat, start_lon: origin?.lon, start_floor: origin?.floor };
}

export function getAirportRoute(
  from: string,
  to: string,
  accessible = false,
  airport = AIRPORT,
  origin?: RouteLocation,
  lang: Lang = "en",
): Promise<Route> {
  return getJson(`/api/airport/${airport}/route`, { src: from, dst: to, accessible, lang, ...routeOriginParams(origin) });
}

export function getNearestNode(lat: number, lon: number, floor: number, airport = AIRPORT): Promise<MapNode> {
  return getJson(`/api/airport/${airport}/nearest`, { lat, lon, floor });
}

export function getAirportNode(nodeId: string, airport = AIRPORT): Promise<AirportNode> {
  return getJson(`/api/airport/${airport}/node/${encodeURIComponent(nodeId)}`);
}

export async function getMapAirports(): Promise<DetectedAirport[]> {
  if (USE_MOCKS) {
    return waitAndReturn(airportsMock.airports as DetectedAirport[]);
  }
  const response = await getJson<AirportsResponse>("/api/airports");
  return response.airports;
}

export function detectAirportAt(lat: number, lon: number): Promise<DetectResponse> {
  return getJson("/api/airports/detect", { lat, lon });
}

export function getExitRoute(
  from: string,
  accessible = false,
  airport = AIRPORT,
  origin?: RouteLocation,
  lang: Lang = "en",
): Promise<Route> {
  return getJson(`/api/airport/${airport}/exit-route`, { src: from, accessible, lang, ...routeOriginParams(origin) });
}

export function locateOnMap(photo: UploadFile, near: string | null, airport = AIRPORT): Promise<MapLocateResponse> {
  return postFile(`/api/airport/${airport}/locate`, photo, { near: near ?? undefined });
}

export function navigateByPhoto(
  photo: UploadFile,
  destination: string,
  near: string | null,
  accessible = false,
  airport = AIRPORT,
): Promise<MapLocateResponse> {
  return postFile(`/api/airport/${airport}/navigate`, photo, { dest: destination, near: near ?? undefined, accessible });
}

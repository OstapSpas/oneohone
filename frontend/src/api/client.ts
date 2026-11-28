/**
 * HTTP-клієнт BUD Buddy.
 *
 * Принципи:
 *  • один базовий URL із EXPO_PUBLIC_API_URL (fallback — localhost);
 *  • жоден виклик не кидає виняток «голим» — завжди ApiError з людським текстом;
 *  • таймаут 12 с, бо на сцені краще показати помилку, ніж вічний спінер;
 *  • усі помилки бекенду мають вигляд {detail: "..."} — витягуємо його.
 */
import Constants from 'expo-constants';

import type {
  ChatRequest,
  ChatResponse,
  ComplaintResponse,
  FlightStatus,
  HealthResponse,
  Hotel,
  LocateResponse,
  Place,
  RightsResponse,
  RouteResult,
  Ticket,
  TransitResponse,
} from './types';

const DEFAULT_URL = 'http://127.0.0.1:8000';

/** Базова адреса бекенду. */
export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ??
  DEFAULT_URL;

const TIMEOUT_MS = 12_000;

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }

  /** Текст, який не соромно показати користувачу. */
  get friendly(): string {
    if (this.status === 0) return 'Немає звʼязку з сервером. Перевірте інтернет або адресу API.';
    if (this.status === 404) return this.detail || 'Не знайдено.';
    if (this.status === 422) return this.detail || 'Не вдалось розпізнати дані.';
    if (this.status >= 500) return 'Сервер тимчасово недоступний. Спробуйте ще раз.';
    return this.detail || `Помилка ${this.status}`;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = TIMEOUT_MS, ...init } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, signal: controller.signal });
  } catch (error) {
    clearTimeout(timer);
    const message = error instanceof Error ? error.message : String(error);
    throw new ApiError(0, `Мережа: ${message}`);
  }
  clearTimeout(timer);

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      detail = typeof body?.detail === 'string' ? body.detail : JSON.stringify(body?.detail ?? body);
    } catch {
      /* тіло не JSON — лишаємо HTTP-код */
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

/** Перевірка звʼязку — використовується на екрані налаштувань. */
export async function health(): Promise<HealthResponse> {
  return request<HealthResponse>('/health', { timeoutMs: 5000 });
}

// --- Квиток -----------------------------------------------------------
/** Розпізнати сирий BCBP-рядок (із QR-коду). */
export async function parseTicketRaw(raw: string): Promise<Ticket> {
  return request<Ticket>('/api/ticket/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  });
}

/**
 * Розпізнати посадковий талон із фото/PDF.
 * `uri` — локальний file:// або base64-URI зображення.
 */
export async function parseTicketFile(
  uri: string,
  fileName = 'boarding-pass.jpg',
  mimeType = 'image/jpeg',
): Promise<Ticket> {
  const form = new FormData();
  // React Native приймає обʼєкт {uri, name, type} замість Blob
  form.append('file', { uri, name: fileName, type: mimeType } as unknown as Blob);

  return request<Ticket>('/api/ticket/parse', {
    method: 'POST',
    body: form,
  });
}

// --- Рейс -------------------------------------------------------------
export async function getFlight(flightIata: string, date?: string): Promise<FlightStatus> {
  return request<FlightStatus>(`/api/flight/${encodeURIComponent(flightIata)}${query({ date })}`);
}

/** Демо-перемикач стану рейсу (тільки для показу на сцені). */
export async function setDemoFlight(payload: {
  flight_iata: string;
  status: FlightStatus['status'];
  delay_min?: number;
  gate?: string;
}): Promise<FlightStatus> {
  return request<FlightStatus>('/api/demo/flight', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function resetDemoFlight(): Promise<{ cleared: number }> {
  return request<{ cleared: number }>('/api/demo/flight/reset', { method: 'POST' });
}

// --- Місця та маршрути ------------------------------------------------
export async function getPlaces(params: {
  category?: string;
  zone?: string;
  floor?: number;
  near_node?: string;
  open_now?: boolean;
} = {}): Promise<Place[]> {
  return request<Place[]>(`/api/places${query(params)}`);
}

export async function getPlace(placeId: string): Promise<Place> {
  return request<Place>(`/api/places/${encodeURIComponent(placeId)}`);
}

export async function getRoute(
  from: string,
  to: string,
  accessible = false,
): Promise<RouteResult> {
  return request<RouteResult>(`/api/route${query({ from, to, accessible })}`);
}

// --- Готелі та транспорт ----------------------------------------------
export async function getHotels(maxKm?: number, limit = 10): Promise<Hotel[]> {
  return request<Hotel[]>(`/api/hotels${query({ max_km: maxKm, limit })}`);
}

export async function getTransit(lat: number, lon: number): Promise<TransitResponse> {
  return request<TransitResponse>(`/api/transit${query({ lat, lon })}`);
}

// --- AI ---------------------------------------------------------------
export async function chat(payload: ChatRequest): Promise<ChatResponse> {
  return request<ChatResponse>('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'uk', ...payload }),
  });
}

/** «Де я?» — фото таблички -> вузол графа. */
export async function locate(uri: string): Promise<LocateResponse> {
  const form = new FormData();
  form.append('file', { uri, name: 'sign.jpg', type: 'image/jpeg' } as unknown as Blob);
  return request<LocateResponse>('/api/locate', { method: 'POST', body: form });
}

export async function getRights(
  flightIata: string,
  opts: { date?: string; from?: string; to?: string } = {},
): Promise<RightsResponse> {
  return request<RightsResponse>(
    `/api/rights${query({
      flight_iata: flightIata,
      date: opts.date,
      from_iata: opts.from,
      to_iata: opts.to,
    })}`,
  );
}

export async function writeComplaint(payload: {
  ticket: Ticket;
  flight: FlightStatus;
  lang?: string;
  details?: string;
}): Promise<ComplaintResponse> {
  return request<ComplaintResponse>('/api/complaint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'uk', ...payload }),
  });
}

// --- Push-сповіщення (F12) --------------------------------------------
export async function registerPushToken(
  expoPushToken: string,
  flightIata: string,
): Promise<{ registered: boolean; flight_iata: string; watchers: number }> {
  return request('/api/push/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expo_push_token: expoPushToken, flight_iata: flightIata }),
  });
}

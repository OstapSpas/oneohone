import { Platform } from "react-native";

import { addMinutes, timeOf } from "@/format";
import type { NearestAirport } from "@/store";
import type { FlightStatus, TransitResponse, TransitStop } from "@/types";

export const CITY_MIN_KM = 2;
const MINUTES_BEFORE_FLIGHT = 120;
export const FALLBACK_TRAVEL_MIN = 45;
const MAX_WALK_KM = 3;
const WALK_MIN_PER_KM = 12;
const MINUTES_PER_DAY = 24 * 60;
const BOLT_URL = "https://bolt.eu";

export interface BusTrip {
  stop: TransitStop;
  priceHuf: number;
  durationMin: number;
  departures: string[];
}

export interface TaxiTrip {
  durationMin: number | null;
  url: string;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function transitOptions(transit: TransitResponse | null) {
  return transit && Array.isArray(transit.options) ? transit.options : [];
}

export function busTrip(transit: TransitResponse | null): BusTrip | null {
  const bus = transitOptions(transit).find((option) => option && option.mode === "bus");
  if (!bus || !bus.nearest_stop || !isPositiveNumber(bus.price_huf) || !isPositiveNumber(bus.duration_min)) {
    return null;
  }
  const departures = bus.nearest_stop.next_departures;
  if (!Array.isArray(departures) || departures.length === 0) {
    return null;
  }
  if (typeof bus.nearest_stop.distance_km !== "number" || !(bus.nearest_stop.distance_km <= MAX_WALK_KM)) {
    return null;
  }
  return {
    stop: bus.nearest_stop,
    priceHuf: bus.price_huf,
    durationMin: bus.duration_min,
    departures: bus.nearest_stop.next_departures.slice(0, 3),
  };
}

export function taxiTrip(transit: TransitResponse | null): TaxiTrip {
  const taxi = transitOptions(transit).find((option) => option && option.mode === "taxi");
  return {
    durationMin: taxi && isPositiveNumber(taxi.duration_min) ? taxi.duration_min : null,
    url: taxi && taxi.url ? taxi.url : BOLT_URL,
  };
}

export function travelMinutes(bus: BusTrip | null, taxi: TaxiTrip): number | null {
  if (bus) {
    return bus.durationMin;
  }
  return taxi.durationMin;
}

export function leaveByTime(flight: FlightStatus | null, minutes: number | null): string | null {
  if (!flight) {
    return null;
  }
  const travel = isPositiveNumber(minutes) ? minutes : FALLBACK_TRAVEL_MIN;
  const departure = flight.estimated_dep || flight.scheduled_dep;
  const leaveAt = addMinutes(departure, -(MINUTES_BEFORE_FLIGHT + travel));
  return leaveAt ? timeOf(leaveAt) : null;
}

export function kmFromDepartureAirport(nearest: NearestAirport | null, departureIata: string): number | null {
  if (!nearest || nearest.iata !== departureIata) {
    return null;
  }
  return nearest.km;
}

export function walkMinutes(distanceKm: number): number {
  return Math.max(1, Math.round(distanceKm * WALK_MIN_PER_KM));
}

export function stopName(name: string): string {
  return name.replace(" (100E)", "");
}

function minutesOfDay(clock: string): number {
  const parts = typeof clock === "string" ? clock.split(":") : [];
  const total = Number(parts[0]) * 60 + Number(parts[1]);
  return Number.isFinite(total) ? total : 0;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

export function clockPlusMinutes(clock: string, minutes: number): string {
  const shift = Number.isFinite(minutes) ? Math.round(minutes) : 0;
  const total = (((minutesOfDay(clock) + shift) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${twoDigits(Math.floor(total / 60))}:${twoDigits(total % 60)}`;
}

function nowMinutesOfDay(timeZone: string | null, now: number): number {
  const options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  const date = new Date(Number.isFinite(now) ? now : Date.now());
  try {
    return minutesOfDay(new Intl.DateTimeFormat("en-GB", { ...options, timeZone: timeZone || undefined }).format(date));
  } catch {
    return minutesOfDay(new Intl.DateTimeFormat("en-GB", options).format(date));
  }
}

export function minutesUntilClock(clock: string, timeZone: string | null, now: number): number {
  const diff = minutesOfDay(clock) - nowMinutesOfDay(timeZone, now);
  if (diff < 0) {
    return diff + MINUTES_PER_DAY;
  }
  return diff;
}

export function walkingDirectionsUrl(lat: number, lon: number): string {
  if (Platform.OS === "ios") {
    return `http://maps.apple.com/?daddr=${lat},${lon}&dirflg=w`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;
}

export function formatHuf(amount: number): string {
  return new Intl.NumberFormat("hu-HU").format(amount);
}

import { LOCALES, type Lang } from "@/i18n/translate";
import type { TFunction } from "@/i18n/useT";

const AIRLINE_NAMES: Record<string, string> = {
  W6: "Wizz Air",
  W4: "Wizz Air Malta",
  W9: "Wizz Air UK",
  WR: "Wizz Air",
  FR: "Ryanair",
  RK: "Ryanair UK",
  LH: "Lufthansa",
  LO: "LOT",
  OS: "Austrian",
  LX: "Swiss",
  SN: "Brussels Airlines",
  EW: "Eurowings",
  U2: "easyJet",
  EC: "easyJet Europe",
  KL: "KLM",
  AF: "Air France",
  BA: "British Airways",
  IB: "Iberia",
  VY: "Vueling",
  TK: "Turkish Airlines",
  PC: "Pegasus",
  AZ: "ITA Airways",
  TP: "TAP Air Portugal",
  SK: "SAS",
  AY: "Finnair",
  A3: "Aegean",
  QR: "Qatar Airways",
  EK: "Emirates",
  LY: "El Al",
  PS: "Ukraine International",
};

const CITY_NAMES: Record<string, string> = {
  BUD: "Budapest",
  MAD: "Madrid",
  LTN: "London",
  BCN: "Barcelona",
  FCO: "Rome",
  CDG: "Paris",
  VIE: "Vienna",
};

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function airlineName(airlineIata: string): string {
  if (!isText(airlineIata)) {
    return "";
  }
  const code = airlineIata.trim().toUpperCase();
  return AIRLINE_NAMES[code] ?? code;
}

interface AirlineTicket {
  airline_iata: string;
  flight_iata: string;
}

export function flightAirline(ticket: AirlineTicket, flight: { airline_name?: string | null } | null | undefined): string {
  const fromFlightNumber = isText(ticket?.flight_iata) ? ticket.flight_iata.slice(0, 2) : "";
  const rawCode = isText(ticket?.airline_iata) && ticket.airline_iata ? ticket.airline_iata : fromFlightNumber;
  const code = rawCode.trim().toUpperCase();
  const backendName = flight && isText(flight.airline_name) ? flight.airline_name.trim() : "";
  if (backendName && backendName.toUpperCase() !== code) {
    return backendName;
  }
  return airlineName(code);
}

export function addAirlineToGreeting(body: string, airline: string): string {
  if (!isText(body)) {
    return "";
  }
  return body.replace("Dear Customer Relations,", `Dear ${airline} Customer Relations,`);
}

export function cityName(airportIata: string): string {
  if (!isText(airportIata)) {
    return "";
  }
  return CITY_NAMES[airportIata] ?? airportIata;
}

export function flightNumber(flightIata: string): string {
  if (!isText(flightIata)) {
    return "";
  }
  const airline = flightIata.slice(0, 2);
  const number = flightIata.slice(2);
  return `${airline} ${number}`;
}

export function hidePnr(text: string, pnr: string): string {
  if (!isText(text)) {
    return "";
  }
  if (!pnr || !isText(pnr)) {
    return text;
  }
  return text.split(pnr).join("[PNR]");
}

export function passengerShortName(fullName: string): string {
  if (!isText(fullName)) {
    return "";
  }
  const parts = fullName.split("/");
  if (parts.length < 2) {
    return fullName;
  }
  const lastName = parts[0];
  const firstName = parts[1];
  return `${firstName} ${lastName.charAt(0)}.`;
}

const NAME_TITLES = ["MR", "MRS", "MS", "MISS", "MSTR", "DR"];

export function passengerFirstName(fullName: string): string {
  if (!isText(fullName)) {
    return "";
  }
  const parts = fullName.split("/");
  const givenNames = parts.length < 2 ? parts[0] : parts[1];
  const words = givenNames.trim().split(/\s+/).filter((word) => word && !NAME_TITLES.includes(word.toUpperCase()));
  if (words.length === 0) {
    return "";
  }
  return capitalize(words[0]);
}

function capitalize(word: string): string {
  const lower = word.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;

interface ParsedIso {
  wallMs: number;
  offsetText: string;
  offsetMinutes: number | null;
}

function parseOffset(text: string): number | null {
  if (!text) {
    return null;
  }
  if (text.toUpperCase() === "Z") {
    return 0;
  }
  const sign = text.startsWith("-") ? -1 : 1;
  const digits = text.slice(1).replace(":", "");
  const hours = Number(digits.slice(0, 2));
  const minutes = digits.length > 2 ? Number(digits.slice(2, 4)) : 0;
  return sign * (hours * 60 + minutes);
}

function parseIso(isoDate: unknown): ParsedIso | null {
  if (!isText(isoDate)) {
    return null;
  }
  const match = ISO_PATTERN.exec(isoDate.trim());
  if (!match) {
    return null;
  }
  const [, year, month, day, hour = "00", minute = "00", second = "00", offsetText = ""] = match;
  const parts = [year, month, day, hour, minute, second].map(Number);
  const [y, mo, d, h, mi, se] = parts;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) {
    return null;
  }
  const wallMs = Date.UTC(y, mo - 1, d, h, mi, se);
  if (!Number.isFinite(wallMs)) {
    return null;
  }
  return { wallMs, offsetText, offsetMinutes: parseOffset(offsetText) };
}

function isoToMs(isoDate: unknown): number | null {
  const parsed = parseIso(isoDate);
  if (!parsed) {
    return null;
  }
  if (parsed.offsetMinutes === null) {
    const local = new Date(parsed.wallMs);
    const localMs = new Date(
      local.getUTCFullYear(),
      local.getUTCMonth(),
      local.getUTCDate(),
      local.getUTCHours(),
      local.getUTCMinutes(),
      local.getUTCSeconds(),
    ).getTime();
    return Number.isFinite(localMs) ? localMs : null;
  }
  return parsed.wallMs - parsed.offsetMinutes * 60000;
}

function normalizedOffset(parsed: ParsedIso): string {
  if (parsed.offsetMinutes === null) {
    return "";
  }
  if (parsed.offsetText.toUpperCase() === "Z") {
    return "Z";
  }
  const sign = parsed.offsetMinutes < 0 ? "-" : "+";
  const total = Math.abs(parsed.offsetMinutes);
  return `${sign}${twoDigits(Math.floor(total / 60))}:${twoDigits(total % 60)}`;
}

function wallIso(wallMs: number): string {
  const date = new Date(wallMs);
  const day = `${date.getUTCFullYear()}-${twoDigits(date.getUTCMonth() + 1)}-${twoDigits(date.getUTCDate())}`;
  const time = `${twoDigits(date.getUTCHours())}:${twoDigits(date.getUTCMinutes())}:${twoDigits(date.getUTCSeconds())}`;
  return `${day}T${time}`;
}

export function timeOf(isoDate: string | null | undefined): string {
  const parsed = parseIso(isoDate);
  if (!parsed) {
    return "—";
  }
  return wallIso(parsed.wallMs).slice(11, 16);
}

function formatDate(isoDate: string, lang: Lang, options: Intl.DateTimeFormatOptions): string {
  const parsed = parseIso(isoDate);
  if (!parsed) {
    return "";
  }
  const noon = new Date(`${wallIso(parsed.wallMs).slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(noon.getTime())) {
    return "";
  }
  try {
    const formatter = new Intl.DateTimeFormat(LOCALES[lang] ?? LOCALES.en, { ...options, timeZone: "UTC" });
    return formatter.format(noon);
  } catch {
    return "";
  }
}

export function shortDate(isoDate: string, lang: Lang): string {
  return formatDate(isoDate, lang, { day: "numeric", month: "short" });
}

export function longDate(isoDate: string, lang: Lang): string {
  return formatDate(isoDate, lang, { day: "numeric", month: "long", year: "numeric" });
}

export function dayLabel(isoDate: string, lang: Lang): string {
  return formatDate(isoDate, lang, { weekday: "short", day: "numeric", month: "short" });
}

export function addMinutes(isoDate: string | null | undefined, minutes: number): string | null {
  const parsed = parseIso(isoDate);
  if (!parsed || !isFiniteNumber(minutes)) {
    return null;
  }
  const shifted = parsed.wallMs + Math.round(minutes * 60000);
  if (!Number.isFinite(new Date(shifted).getTime())) {
    return null;
  }
  return wallIso(shifted) + normalizedOffset(parsed);
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

export function localIsoDate(timeMs: number): string {
  if (!isFiniteNumber(timeMs)) {
    return "";
  }
  const date = new Date(timeMs);
  if (!Number.isFinite(date.getTime())) {
    return "";
  }
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const offsetHours = twoDigits(Math.floor(Math.abs(offsetMinutes) / 60));
  const offsetRest = twoDigits(Math.abs(offsetMinutes) % 60);
  const day = `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
  const time = `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}:00`;
  return `${day}T${time}${sign}${offsetHours}:${offsetRest}`;
}

export function minutesBetween(start: string | null | undefined, end: string | null | undefined): number | null {
  const startMs = isoToMs(start);
  const endMs = isoToMs(end);
  if (startMs === null || endMs === null) {
    return null;
  }
  return Math.round((endMs - startMs) / 60000);
}

export function minutesUntil(isoDate: string | null | undefined, now: number = Date.now()): number | null {
  const targetMs = isoToMs(isoDate);
  if (targetMs === null || !isFiniteNumber(now)) {
    return null;
  }
  return Math.round((targetMs - now) / 60000);
}

export function shortDuration(totalMinutes: number): string {
  if (!isFiniteNumber(totalMinutes)) {
    return "";
  }
  const safeMinutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function minutesAgo(isoDate: string, t: TFunction): string {
  const thenMs = isoToMs(isoDate);
  if (thenMs === null) {
    return "";
  }
  const minutes = Math.max(0, Math.round((Date.now() - thenMs) / 60000));
  if (minutes < 1) {
    return t("justNow");
  }
  if (minutes < 60) {
    return t("minAgo", { minutes });
  }
  return t("hoursAgo", { hours: Math.floor(minutes / 60) });
}

export function closingTime(hours: string | null | undefined): string | null {
  if (!isText(hours) || !hours || hours === "24/7") {
    return null;
  }
  const parts = hours.split("-");
  if (parts.length !== 2) {
    return null;
  }
  return parts[1];
}

export function kilometers(distanceKm: number): string {
  if (!isFiniteNumber(distanceKm)) {
    return "";
  }
  const text = String(Math.round(distanceKm));
  if (text.length <= 3) {
    return text;
  }
  return `${text.slice(0, -3)} ${text.slice(-3)}`;
}

export function compensationForDistance(distanceKm: number | null | undefined): number | null {
  if (!isFiniteNumber(distanceKm) || distanceKm <= 0) {
    return null;
  }
  if (distanceKm <= 1500) {
    return 250;
  }
  if (distanceKm <= 3500) {
    return 400;
  }
  return 600;
}

function lastWord(text: string): string {
  const words = text.trim().split(/\s+/);
  return capitalize(words[words.length - 1]);
}

export function shortSourceTitle(title: string): string {
  if (!isText(title)) {
    return "";
  }
  const regulation = /regulation\D*?(\d+)\/\d{4}/i.exec(title);
  if (!regulation) {
    return title;
  }
  const parts = [`EU ${regulation[1]}`];
  const article = /article\s+(\d+)/i.exec(title);
  if (article) {
    parts.push(`Art. ${article[1]}`);
  }
  const topic = title.split(/\s[–—-]\s/)[1];
  if (topic) {
    parts.push(lastWord(topic));
  }
  return parts.join(" · ");
}

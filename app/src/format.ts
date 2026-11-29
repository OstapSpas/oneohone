import type { TFunction } from "@/i18n/useT";

const AIRLINE_NAMES: Record<string, string> = {
  W6: "Wizz Air",
  FR: "Ryanair",
  LH: "Lufthansa",
  LO: "LOT",
  KL: "KLM",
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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function airlineName(airlineIata: string): string {
  return AIRLINE_NAMES[airlineIata] ?? airlineIata;
}

export function flightAirline(airlineIata: string, flight: { airline_name?: string | null } | null | undefined): string {
  if (flight && flight.airline_name) {
    return flight.airline_name;
  }
  return airlineName(airlineIata);
}

export function cityName(airportIata: string): string {
  return CITY_NAMES[airportIata] ?? airportIata;
}

export function flightNumber(flightIata: string): string {
  const airline = flightIata.slice(0, 2);
  const number = flightIata.slice(2);
  return `${airline} ${number}`;
}

export function hidePnr(text: string, pnr: string): string {
  if (!pnr) {
    return text;
  }
  return text.split(pnr).join("[PNR]");
}

export function passengerShortName(fullName: string): string {
  const parts = fullName.split("/");
  if (parts.length < 2) {
    return fullName;
  }
  const lastName = parts[0];
  const firstName = parts[1];
  return `${firstName} ${lastName.charAt(0)}.`;
}

export function passengerFirstName(fullName: string): string {
  const parts = fullName.split("/");
  const firstName = parts.length < 2 ? parts[0] : parts[1];
  return capitalize(firstName.trim());
}

function capitalize(word: string): string {
  const lower = word.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function timeOf(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return "—";
  }
  return isoDate.slice(11, 16);
}

export function shortDate(isoDate: string): string {
  const day = Number(isoDate.slice(8, 10));
  const month = MONTHS[Number(isoDate.slice(5, 7)) - 1];
  return `${day} ${month}`;
}

export function longDate(isoDate: string): string {
  const day = Number(isoDate.slice(8, 10));
  const month = LONG_MONTHS[Number(isoDate.slice(5, 7)) - 1];
  const year = isoDate.slice(0, 4);
  return `${day} ${month} ${year}`;
}

export function dayLabel(isoDate: string): string {
  const date = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  const weekday = WEEKDAYS[date.getUTCDay()];
  return `${weekday} ${shortDate(isoDate)}`;
}

export function addMinutes(isoDate: string | null | undefined, minutes: number): string | null {
  if (!isoDate) {
    return null;
  }
  const wallTime = isoDate.slice(0, 19);
  const offset = isoDate.slice(19);
  const shifted = new Date(new Date(`${wallTime}Z`).getTime() + minutes * 60000);
  return shifted.toISOString().slice(0, 19) + offset;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

export function localIsoDate(timeMs: number): string {
  const date = new Date(timeMs);
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const offsetHours = twoDigits(Math.floor(Math.abs(offsetMinutes) / 60));
  const offsetRest = twoDigits(Math.abs(offsetMinutes) % 60);
  const day = `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
  const time = `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}:00`;
  return `${day}T${time}${sign}${offsetHours}:${offsetRest}`;
}

export function minutesBetween(start: string | null | undefined, end: string | null | undefined): number | null {
  if (!start || !end) {
    return null;
  }
  const diffMs = new Date(end).getTime() - new Date(start).getTime();
  return Math.round(diffMs / 60000);
}

export function minutesUntil(isoDate: string | null | undefined, now: number = Date.now()): number | null {
  if (!isoDate) {
    return null;
  }
  const diffMs = new Date(isoDate).getTime() - now;
  return Math.round(diffMs / 60000);
}

export function shortDuration(totalMinutes: number): string {
  const safeMinutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function minutesAgo(isoDate: string, t: TFunction): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(isoDate).getTime()) / 60000));
  if (minutes < 1) {
    return t("justNow");
  }
  if (minutes < 60) {
    return t("minAgo", { minutes });
  }
  return t("hoursAgo", { hours: Math.floor(minutes / 60) });
}

export function closingTime(hours: string | null | undefined): string | null {
  if (!hours || hours === "24/7") {
    return null;
  }
  const parts = hours.split("-");
  if (parts.length !== 2) {
    return null;
  }
  return parts[1];
}

export function kilometers(distanceKm: number): string {
  const text = String(Math.round(distanceKm));
  if (text.length <= 3) {
    return text;
  }
  return `${text.slice(0, -3)} ${text.slice(-3)}`;
}

export function compensationForDistance(distanceKm: number | null | undefined): number | null {
  if (!distanceKm) {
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

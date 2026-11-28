import type { FlightStatus, Ticket } from "@/types";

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

export function airlineName(airlineIata: string): string {
  return AIRLINE_NAMES[airlineIata] ?? airlineIata;
}

export function cityName(airportIata: string): string {
  return CITY_NAMES[airportIata] ?? airportIata;
}

export function flightNumber(flightIata: string): string {
  const airline = flightIata.slice(0, 2);
  const number = flightIata.slice(2);
  return `${airline} ${number}`;
}

export function maskPnr(pnr: string): string {
  return pnr.slice(0, 2) + "****";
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

export function passengerFullName(fullName: string): string {
  const parts = fullName.split("/");
  if (parts.length < 2) {
    return fullName;
  }
  const lastName = capitalize(parts[0]);
  const firstName = capitalize(parts[1]);
  return `${firstName} ${lastName}`;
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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function shortDate(isoDate: string): string {
  const day = Number(isoDate.slice(8, 10));
  const month = MONTHS[Number(isoDate.slice(5, 7)) - 1];
  return `${day} ${month}`;
}

export function minutesUntil(isoDate: string | null | undefined): number | null {
  if (!isoDate) {
    return null;
  }
  const diffMs = new Date(isoDate).getTime() - Date.now();
  return Math.round(diffMs / 60000);
}

export function formatDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return `${minutes} min`;
  }
  if (minutes === 0) {
    return `${hours} h`;
  }
  return `${hours} h ${minutes} min`;
}

export function minutesAgo(isoDate: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(isoDate).getTime()) / 60000));
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  return `${Math.floor(minutes / 60)} h ago`;
}

export function isOpenNow(hours: string | null | undefined): boolean {
  if (!hours) {
    return false;
  }
  if (hours === "24/7") {
    return true;
  }
  const parts = hours.split("-");
  if (parts.length !== 2) {
    return false;
  }
  const now = new Date();
  const nowText = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return nowText >= parts[0] && nowText < parts[1];
}

export function flightRouteText(ticket: Ticket, flight: FlightStatus | null): string {
  const departure = timeOf(flight?.scheduled_dep);
  return `${flightNumber(ticket.flight_iata)} · ${cityName(ticket.from)} → ${cityName(ticket.to)} · ${departure}`;
}

export function disruptionTitle(flight: FlightStatus | null): string {
  if (flight?.status === "cancelled") {
    return "Flight cancelled";
  }
  if (flight?.status === "delayed") {
    return `Flight delayed ${formatDuration(flight.delay_min ?? 0)}`;
  }
  return "Flight help";
}

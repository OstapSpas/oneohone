import { minutesBetween } from "@/format";
import type { FlightStatus, Ticket } from "@/types";

export type FlightState = "on_time" | "delayed" | "cancelled" | "missed";
export type BoardingPhase = "start" | "plan" | "gate" | "boarded";
export type TripPhase = "departure" | "arrived";

export const DELAY_THRESHOLD_MIN = 15;
export const GATE_PHASE_MIN = 40;

const CANCELLED_STATUSES = ["canceled", "cancelled"];
const DEPARTED_STATUSES = ["departed", "enroute", "landed", "arrived"];
const JUST_DEPARTED_STATUSES = ["departed", "enroute"];
const LANDED_STATUSES = ["landed", "arrived"];

function simpleStatus(flight: FlightStatus): string {
  return flight.status.toLowerCase().replace(/[^a-z]/g, "");
}

export function hasDeparted(flight: FlightStatus | null): boolean {
  if (!flight) {
    return false;
  }
  return DEPARTED_STATUSES.includes(simpleStatus(flight));
}

export function hasJustDeparted(flight: FlightStatus | null): boolean {
  if (!flight) {
    return false;
  }
  return JUST_DEPARTED_STATUSES.includes(simpleStatus(flight));
}

export function hasLanded(flight: FlightStatus | null): boolean {
  if (!flight) {
    return false;
  }
  return LANDED_STATUSES.includes(simpleStatus(flight));
}

export function getTripPhase(
  ticket: Ticket,
  flight: FlightStatus | null,
  boarded: boolean | null,
  airportIata: string | null,
  atAirport: boolean,
): TripPhase {
  if (atAirport && airportIata === ticket.to) {
    return "arrived";
  }
  if (hasLanded(flight) && boarded !== false) {
    return "arrived";
  }
  return "departure";
}

export function getFlightState(flight: FlightStatus | null, boarded: boolean | null): FlightState {
  if (!flight) {
    return "on_time";
  }
  if (CANCELLED_STATUSES.includes(simpleStatus(flight))) {
    return "cancelled";
  }
  if (hasDeparted(flight)) {
    const waitingForAnswer = boarded === null && hasJustDeparted(flight);
    if (boarded === true || waitingForAnswer) {
      return "on_time";
    }
    return "missed";
  }
  const delay = minutesBetween(flight.scheduled_dep, flight.estimated_dep) ?? 0;
  if (delay > DELAY_THRESHOLD_MIN) {
    return "delayed";
  }
  return "on_time";
}

export function getBoardingPhase(atAirport: boolean, minutesToBoarding: number | null, boarded: boolean | null): BoardingPhase {
  if (boarded === true) {
    return "boarded";
  }
  if (minutesToBoarding !== null && minutesToBoarding <= GATE_PHASE_MIN) {
    return "gate";
  }
  if (atAirport) {
    return "plan";
  }
  return "start";
}

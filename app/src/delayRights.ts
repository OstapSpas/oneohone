import { compensationForDistance, minutesBetween } from "@/format";
import type { FlightStatus, RightsResponse } from "@/types";

const SHORT_DELAY_MAX_MIN = 240;
const REFUND_DELAY_MIN = 300;
const COMPENSATION_ARRIVAL_DELAY_MIN = 180;

export interface DelayRights {
  delayMin: number;
  careHours: number;
  mealsDue: boolean;
  hotelDue: boolean;
  compensation: number | null;
  refundDue: boolean;
  nextDay: boolean;
  shortDelay: boolean;
}

export function isOtherDay(isoDate: string | null | undefined, referenceIsoDate: string | null | undefined): boolean {
  if (!isoDate || !referenceIsoDate) {
    return false;
  }
  return isoDate.slice(0, 10) !== referenceIsoDate.slice(0, 10);
}

export function careThresholdHours(distanceKm: number | null | undefined): number {
  if (!distanceKm || distanceKm <= 1500) {
    return 2;
  }
  if (distanceKm <= 3500) {
    return 3;
  }
  return 4;
}

export function departureDelay(flight: FlightStatus): number {
  if (flight.delay_min) {
    return flight.delay_min;
  }
  const fromTimes = minutesBetween(flight.scheduled_dep, flight.estimated_dep);
  return fromTimes ?? 0;
}

function arrivalDelay(flight: FlightStatus, delayMin: number): number {
  const fromTimes = minutesBetween(flight.scheduled_arr, flight.estimated_arr);
  return fromTimes ?? delayMin;
}

function compensationFor(flight: FlightStatus, rights: RightsResponse | null, delayMin: number): number | null {
  if (arrivalDelay(flight, delayMin) < COMPENSATION_ARRIVAL_DELAY_MIN) {
    return null;
  }
  if (rights) {
    return rights.compensation_eur ?? null;
  }
  return compensationForDistance(flight.distance_km);
}

export function getDelayRights(flight: FlightStatus, rights: RightsResponse | null): DelayRights {
  const delayMin = departureDelay(flight);
  const careHours = careThresholdHours(flight.distance_km);
  const mealsDue = delayMin >= careHours * 60;
  const nextDay = isOtherDay(flight.estimated_dep, flight.scheduled_dep);
  return {
    delayMin,
    careHours,
    mealsDue,
    hotelDue: mealsDue && nextDay,
    compensation: compensationFor(flight, rights, delayMin),
    refundDue: delayMin >= REFUND_DELAY_MIN,
    nextDay,
    shortDelay: !nextDay && delayMin < SHORT_DELAY_MAX_MIN,
  };
}

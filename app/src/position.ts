import type { NavPosition } from "@/types";

export const POSITION_STALE_MS = 10 * 60000;

export function isPositionFresh(position: NavPosition | null, now: number = Date.now()): boolean {
  if (!position) {
    return false;
  }
  return now - position.at < POSITION_STALE_MS;
}

export function minutesSince(time: number, now: number = Date.now()): number {
  return Math.max(1, Math.round((now - time) / 60000));
}

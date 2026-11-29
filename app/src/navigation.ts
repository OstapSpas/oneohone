import { router } from "expo-router";

import { useStore } from "@/store";
import type { NavDestination, NavPosition } from "@/types";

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

export function openMap(destination: NavDestination) {
  useStore.getState().setDestination(destination);
  router.navigate("/map");
}

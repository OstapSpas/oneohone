import { router } from "expo-router";

import { useStore } from "@/store";
import type { NavDestination } from "@/types";

export const AIRLINE_DESK_PLACE = "info_sky";

export function openAirlineDesk() {
  openMap({ type: "place", id: AIRLINE_DESK_PLACE });
}

export function openMap(destination: NavDestination) {
  useStore.getState().setDestination(destination);
  router.navigate("/map");
}

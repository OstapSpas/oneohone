import { router } from "expo-router";

import { useStore } from "@/store";
import type { NavDestination } from "@/types";

export function openMap(destination: NavDestination) {
  useStore.getState().setDestination(destination);
  router.navigate("/map");
}

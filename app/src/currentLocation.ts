import { useEffect, useState } from "react";

import { getAirportNode } from "@/api";
import { useStore } from "@/store";
import type { Zone } from "@/types";
import type { TextKey } from "@/i18n/translate";
import type { TFunction } from "@/i18n/useT";

export const ZONE_LABELS: Record<Zone, TextKey> = {
  landside: "zoneLandside",
  airside_schengen: "zoneSchengen",
  airside_non_schengen: "zoneNonSchengen",
};

export interface CurrentLocation {
  airport: string;
  zone: Zone | null;
  floor: number | null;
}

export function useCurrentLocation(): CurrentLocation {
  const detectedAirport = useStore((state) => state.airport);
  const navigation = useStore((state) => state.navigation);
  const exploring = useStore((state) => state.exploreAirport !== null && state.ticket === null);
  const [zone, setZone] = useState<Zone | null>(null);

  const position = navigation.position;
  const nodeId = position ? position.nodeId : null;
  const useDetected = detectedAirport !== null && !exploring;
  const airport = useDetected && detectedAirport ? detectedAirport.iata : navigation.airport;

  useEffect(() => {
    setZone(null);
    if (!nodeId) {
      return;
    }
    getAirportNode(nodeId, navigation.airport)
      .then((node) => setZone(node.zone ?? null))
      .catch(() => setZone(null));
  }, [nodeId, navigation.airport]);

  return { airport, zone, floor: position ? position.floor : null };
}

export function levelText(floor: number, t: TFunction): string {
  return t("levelValue", { floor });
}

export function locationText(location: CurrentLocation, t: TFunction): string {
  const parts: string[] = [];
  if (location.zone) {
    parts.push(t(ZONE_LABELS[location.zone]));
  } else {
    parts.push(location.airport);
  }
  if (location.floor !== null) {
    parts.push(levelText(location.floor, t));
  }
  return parts.join(" · ");
}

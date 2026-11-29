import { useEffect } from "react";

import type { Place, Route } from "@/types";

export interface MapPoint {
  lat: number;
  lon: number;
  floor: number;
}

export interface MapCommand {
  fn: string;
  args: unknown[];
}

export interface MapMessage {
  type?: string;
  id?: string;
  lat?: number;
  lon?: number;
  floor?: number;
  message?: string;
}

export interface AirportMapProps {
  airport: string;
  places: Place[];
  route: Route | null;
  current: (MapPoint & { animate?: boolean }) | null;
  consumeCameraFocus: () => boolean;
  highlightIds: string[];
  focusPlace: Place | null;
  onSelectPlace: (placeId: string) => void;
  onTapMap: (point: MapPoint) => void;
  onClearCurrent: () => void;
  onError: (message: string) => void;
}

export function parseMapMessage(raw: unknown): MapMessage | null {
  if (typeof raw !== "string") {
    return null;
  }
  try {
    return JSON.parse(raw) as MapMessage;
  } catch {
    return null;
  }
}

export function handleMapMessage(message: MapMessage | null, props: AirportMapProps, onReady: () => void) {
  if (!message) {
    return;
  }
  if (message.type === "ready") {
    onReady();
    return;
  }
  if (message.type === "selectPlace" && message.id) {
    props.onSelectPlace(message.id);
    return;
  }
  if (message.type === "tapMap" && message.lat != null && message.lon != null && message.floor != null) {
    props.onTapMap({ lat: message.lat, lon: message.lon, floor: message.floor });
    return;
  }
  if (message.type === "clearCurrent") {
    props.onClearCurrent();
    return;
  }
  if (message.type === "error") {
    props.onError(message.message ?? "unknown error");
  }
}

export function useMapCommands(ready: boolean, props: AirportMapProps, send: (command: MapCommand) => void) {
  const { places, route, current, consumeCameraFocus, highlightIds, focusPlace } = props;

  useEffect(() => {
    if (ready) {
      send({ fn: "setPlaces", args: [places, highlightIds] });
    }
  }, [ready, places, highlightIds]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    if (route) {
      send({ fn: "setRoute", args: [route] });
    } else {
      send({ fn: "clearRoute", args: [] });
    }
  }, [ready, route]);

  useEffect(() => {
    if (ready && focusPlace && focusPlace.lat != null && focusPlace.lon != null) {
      send({ fn: "focus", args: [focusPlace.lon, focusPlace.lat] });
    }
  }, [ready, focusPlace]);

  useEffect(() => {
    if (ready) {
      send({ fn: "setCurrent", args: [current, { animate: current?.animate, focus: !!current && consumeCameraFocus() }] });
    }
  }, [ready, current, consumeCameraFocus]);
}

export function gateCode(ref: string): string | null {
  const match = /^gate_?([a-z]\d+)$/i.exec(ref) ?? /^([a-z]\d+)$/i.exec(ref);
  if (!match) {
    return null;
  }
  return match[1].toUpperCase();
}

function hasAlias(place: Place, ref: string): boolean {
  if (!place.aliases) {
    return false;
  }
  return place.aliases.includes(ref);
}

export function findMapPlace(places: Place[], ref: string): Place | null {
  const byId = places.find((place) => place.id === ref);
  if (byId) {
    return byId;
  }
  const byAlias = places.find((place) => hasAlias(place, ref));
  if (byAlias) {
    return byAlias;
  }
  const code = gateCode(ref);
  if (!code) {
    return null;
  }
  const gate = places.find(
    (place) => place.category === "gate" && place.name.toUpperCase().replace("GATE", "").trim() === code,
  );
  return gate ?? null;
}

export function normalizeName(name: string | null | undefined): string {
  let text = (name ?? "").toLowerCase();
  text = text.replace(/[’']/g, "").replace(/&/g, " ");
  text = text.replace(/-\s*skycourt/g, " ");
  text = text.replace(/\b(2a|2b|kitchen)\b/g, " ");
  return text.replace(/[^a-z0-9]/g, "");
}

export function findMapPlaceByName(places: Place[], name: string, zone: string | null): Place | null {
  const key = normalizeName(name);
  if (!key) {
    return null;
  }
  const sameName = places.filter((place) => normalizeName(place.name) === key);
  const sameZone = sameName.filter((place) => place.zone === zone);
  if (sameZone.length === 1) {
    return sameZone[0];
  }
  if (sameName.length === 1) {
    return sameName[0];
  }
  return null;
}

import { getAirportPlaces, getPlaces, getRoute } from "@/api";
import { closingTime } from "@/format";
import type { Place, PlaceCategory } from "@/types";
import type { TFunction } from "@/i18n/useT";

export type PlaceKind =
  | "food" | "coffee" | "shop" | "pharmacy" | "wc"
  | "assist" | "lounge" | "kids" | "charge" | "bakery";

export interface PlaceItem {
  id: string;
  name: string;
  kind: PlaceKind;
  walkMinutes: number;
  hours?: string | null;
  stepFree: boolean;
  onRouteToGate: boolean;
  note?: string | null;
  priceLevel?: 1 | 2 | 3 | null;
  imageUrl?: string | null;
  imageCredit?: string | null;
}

const LEGACY_AIRPORT = "BUD";

const KIND_BY_CATEGORY: Partial<Record<PlaceCategory, PlaceKind>> = {
  food: "food",
  cafe: "coffee",
  shop: "shop",
  pharmacy: "pharmacy",
  toilet: "wc",
  prm_assist: "assist",
  lounge: "lounge",
  kids: "kids",
  charge: "charge",
  bakery: "bakery",
};

export function placeKind(category: PlaceCategory): PlaceKind | null {
  return KIND_BY_CATEGORY[category] ?? null;
}

function toPlaceItem(place: Place, kind: PlaceKind, walkMinutes: number): PlaceItem {
  return {
    id: place.id,
    name: place.name,
    kind,
    walkMinutes,
    hours: place.hours,
    stepFree: place.accessible === true,
    onRouteToGate: place.on_route_to_gate === true,
    note: place.note,
    priceLevel: place.price_level,
    imageUrl: place.image_url,
    imageCredit: place.image_credit,
  };
}

async function walkMinutesTo(place: Place, startNode: string, accessible: boolean): Promise<number> {
  if (place.walk_minutes) {
    return place.walk_minutes;
  }
  const route = await getRoute(startNode, place.id, accessible);
  return Math.max(1, Math.round(route.minutes));
}

export async function loadPlaceItems(startNode: string, accessible: boolean, gate: string | null): Promise<PlaceItem[]> {
  const places = await getPlaces(undefined, { from: startNode, gate, accessible });
  const items: PlaceItem[] = [];
  for (const place of places) {
    const kind = placeKind(place.category);
    if (kind) {
      const walkMinutes = await walkMinutesTo(place, startNode, accessible);
      items.push(toPlaceItem(place, kind, walkMinutes));
    }
  }
  return items;
}

export async function loadExplorePlaceItems(airport: string, startNode: string, accessible: boolean): Promise<PlaceItem[]> {
  if (airport === LEGACY_AIRPORT) {
    return loadPlaceItems(startNode, accessible, null);
  }
  const places = await getAirportPlaces(airport);
  const items: PlaceItem[] = [];
  for (const place of places) {
    const kind = placeKind(place.category);
    if (kind) {
      items.push(toPlaceItem(place, kind, place.walk_minutes ?? 0));
    }
  }
  return items;
}

function minutesOfDay(time: string): number | null {
  const parts = time.split(":");
  if (parts.length !== 2) {
    return null;
  }
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) {
    return null;
  }
  return hours * 60 + minutes;
}

export function isOpenNow(hours: string | null | undefined, now: number): boolean {
  if (!hours || hours === "24/7") {
    return true;
  }
  const parts = hours.split("-");
  if (parts.length !== 2) {
    return true;
  }
  const opens = minutesOfDay(parts[0]);
  const closes = minutesOfDay(parts[1]);
  if (opens === null || closes === null) {
    return true;
  }
  const date = new Date(now);
  const current = date.getHours() * 60 + date.getMinutes();
  if (opens <= closes) {
    return current >= opens && current < closes;
  }
  return current >= opens || current < closes;
}

export function openUntilText(hours: string | null | undefined, t: TFunction): string | null {
  if (hours === "24/7") {
    return t("open247");
  }
  const closes = closingTime(hours);
  if (closes) {
    return t("openUntil", { time: closes });
  }
  return null;
}

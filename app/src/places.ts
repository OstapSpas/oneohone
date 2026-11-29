import { getAirportPlaces, getAirportRoute, getPlaces } from "@/api";
import { closingTime } from "@/format";
import { findMapPlace } from "@/mapBridge";
import { isPositionFresh } from "@/position";
import type { NavPosition, Place, PlaceCategory, Route, RouteLocation } from "@/types";
import type { TFunction } from "@/i18n/useT";

export type PlaceKind =
  | "food" | "coffee" | "shop" | "pharmacy" | "wc"
  | "assist" | "lounge" | "kids" | "charge" | "bakery";

export interface PlaceItem {
  id: string;
  name: string;
  kind: PlaceKind;
  walkMinutes: number;
  routeDistance?: number;
  hours?: string | null;
  stepFree: boolean;
  onRouteToGate: boolean;
  note?: string | null;
  priceLevel?: 1 | 2 | 3 | null;
  imageUrl?: string | null;
  imageCredit?: string | null;
  location?: Pick<Place, "map_place_id" | "lat" | "lon" | "x" | "y" | "floor" | "zone"> & { nearbyGate?: string };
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

export function toPlaceItem<Kind extends PlaceKind | null>(place: Place, kind: Kind, walkMinutes: number): Omit<PlaceItem, "kind"> & { kind: Kind } {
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
    location: {
      map_place_id: place.map_place_id,
      lat: place.lat,
      lon: place.lon,
      x: place.x,
      y: place.y,
      floor: place.floor,
      zone: place.zone,
    },
  };
}

export function isNavigablePlace(place: Place): place is Place & RouteLocation {
  return Boolean(place.node_id) && typeof place.lat === "number" && Number.isFinite(place.lat)
    && typeof place.lon === "number" && Number.isFinite(place.lon) && Number.isFinite(place.floor);
}

export function normalizedName(name: string): string {
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function resolveMapPlace(places: Place[], ref: string, recommendation?: Place | null) {
  for (const id of [recommendation?.map_place_id, ref, ...(recommendation?.aliases ?? [])]) {
    if (!id) continue;
    const match = findMapPlace(places, id);
    if (match && isNavigablePlace(match)) return match;
  }
  const name = normalizedName(recommendation?.name ?? ref);
  if (!name) return null;
  const matches = places.filter(isNavigablePlace).filter((place) =>
    (!recommendation || place.category === recommendation.category) &&
    [place.name, ...(place.aliases ?? [])].some((label) => normalizedName(label) === name));
  return matches.length === 1 ? matches[0] : null;
}

export function isUsableMapRoute(route: Route, position: RouteLocation, destination: RouteLocation | null): boolean {
  const end = destination ?? route.exit;
  const first = route.path[0];
  const last = route.path[route.path.length - 1];
  if (!first || !last || !end || !Number.isFinite(route.minutes) || route.minutes < 0
    || !Number.isFinite(route.distance_m) || route.distance_m < 0) return false;
  if (first.lat !== position.lat || first.lon !== position.lon || first.floor !== position.floor
    || last.lat !== end.lat || last.lon !== end.lon || last.floor !== end.floor) return false;
  // A zero-length route only establishes arrival when the selected position is the destination.
  return route.distance_m > 0 || (position.lat === end.lat && position.lon === end.lon && position.floor === end.floor);
}

export async function loadPlaceItems(airport: string, position: NavPosition | null, accessible: boolean, gate?: string | null): Promise<PlaceItem[]> {
  const [places, mapPlaces] = await Promise.all([
    airport === LEGACY_AIRPORT ? getPlaces() : Promise.resolve(null),
    getAirportPlaces(airport).catch((error) => {
      if (airport !== LEGACY_AIRPORT) throw error;
      return [];
    }),
  ]);
  const origin = position && isPositionFresh(position) ? position : null;
  const gatePlace = origin && gate ? resolveMapPlace(mapPlaces, gate) : null;
  const directRoute = gatePlace && origin
    ? getAirportRoute(origin.nodeId, gatePlace.id, accessible, airport, origin).catch(() => null)
    : Promise.resolve(null);
  const items = await Promise.all((places ?? mapPlaces).map(async (place): Promise<PlaceItem | null> => {
    const kind = placeKind(place.category);
    if (!kind) return null;
    const target = origin ? resolveMapPlace(mapPlaces, place.id, place) : null;
    let walkMinutes = 0;
    let routeDistance: number | undefined;
    let onRouteToGate = false;
    if (target && origin) {
      const route = await getAirportRoute(origin.nodeId, target.id, accessible, airport, origin).catch(() => null);
      if (route && isUsableMapRoute(route, origin, target)) {
        routeDistance = route.distance_m;
        if (route.distance_m > 0) walkMinutes = Math.max(1, Math.round(route.minutes));
        const direct = await directRoute;
        if (direct && gatePlace && target.node_id && isUsableMapRoute(direct, origin, gatePlace)) {
          const onward = await getAirportRoute(target.node_id, gatePlace.id, accessible, airport, target).catch(() => null);
          onRouteToGate = onward !== null && isUsableMapRoute(onward, target, gatePlace)
            && route.minutes + onward.minutes - direct.minutes <= 2;
        }
      }
    }
    const item = toPlaceItem(place, kind, walkMinutes);
    if (!places && item.location && isNavigablePlace(place)) {
      let nearest = 150;
      for (const gate of mapPlaces) {
        if (gate.category !== "gate" || gate.floor !== place.floor || gate.zone !== place.zone || !isNavigablePlace(gate)) continue;
        const longitudeScale = Math.cos(place.lat * Math.PI / 180);
        const meters = 111_200 * Math.hypot(place.lat - gate.lat, (place.lon - gate.lon) * longitudeScale);
        if (meters < nearest) {
          nearest = meters;
          item.location.nearbyGate = gate.name;
        }
      }
    }
    return { ...item, onRouteToGate, routeDistance };
  }));
  return items.filter((item): item is PlaceItem => item !== null);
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

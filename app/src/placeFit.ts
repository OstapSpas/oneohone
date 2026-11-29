import type { PlaceItem, PlaceKind } from "@/places";

export type Fit = "fits" | "tight" | "no";

export interface PlaceFit {
  fit: Fit;
  totalMinutes: number;
}

export const VISIT_MINUTES: Record<PlaceKind, number> = {
  food: 35,
  coffee: 15,
  shop: 15,
  pharmacy: 10,
  wc: 5,
  assist: 10,
  lounge: 40,
  kids: 20,
  charge: 5,
  bakery: 8,
};

const TIGHT_EXTRA_MINUTES = 10;

export function getPlaceFit(place: PlaceItem, freeMinutes: number): PlaceFit {
  if (place.walkMinutes <= 0) return { fit: "no", totalMinutes: 0 };
  const totalMinutes = place.walkMinutes * 2 + VISIT_MINUTES[place.kind];
  if (totalMinutes <= freeMinutes) {
    return { fit: "fits", totalMinutes };
  }
  if (totalMinutes <= freeMinutes + TIGHT_EXTRA_MINUTES) {
    return { fit: "tight", totalMinutes };
  }
  return { fit: "no", totalMinutes };
}

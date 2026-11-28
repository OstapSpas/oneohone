import { CATEGORY_LOOKS } from "@/components/CategoryIcon";
import { getPlaceFit, type Fit, type PlaceFit } from "@/placeFit";
import { isOpenNow, type PlaceItem, type PlaceKind } from "@/places";

export type FilterId = "open" | "fits" | "step" | "budget";
export type CategoryChoice = PlaceKind | "all";
export type SectionId = "near" | "route" | "recommended";

export const FILTER_IDS: FilterId[] = ["open", "fits", "step", "budget"];
export const SECTION_IDS: SectionId[] = ["near", "route", "recommended"];

export const FILTER_LABELS: Record<FilterId, string> = {
  open: "Open now",
  fits: "Fits my time",
  step: "Step-free",
  budget: "€ Budget",
};

const MAX_RECOMMENDED = 5;

const FIT_RANK: Record<Fit, number> = {
  fits: 0,
  tight: 1,
  no: 2,
};

export interface SectionPlace {
  place: PlaceItem;
  placeFit: PlaceFit;
}

export interface PlaceSection {
  id: SectionId;
  title: string;
  subtitle: string | null;
  items: SectionPlace[];
}

export interface PlaceSearch {
  query: string;
  category: CategoryChoice;
  filters: FilterId[];
  freeMinutes: number;
  now: number;
}

function matchesQuery(place: PlaceItem, query: string): boolean {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) {
    return true;
  }
  const label = CATEGORY_LOOKS[place.kind].label;
  const searchText = `${place.name} ${label} ${place.kind}`.toLowerCase();
  return searchText.includes(cleanQuery);
}

function matchesCategory(place: PlaceItem, category: CategoryChoice): boolean {
  if (category === "all") {
    return true;
  }
  if (category === "food" && place.kind === "bakery") {
    return true;
  }
  return place.kind === category;
}

function isBudget(place: PlaceItem): boolean {
  return !place.priceLevel || place.priceLevel === 1;
}

function passesFilters(item: SectionPlace, filters: FilterId[], now: number): boolean {
  if (filters.includes("open") && !isOpenNow(item.place.hours, now)) {
    return false;
  }
  if (filters.includes("fits") && item.placeFit.fit === "no") {
    return false;
  }
  if (filters.includes("step") && !item.place.stepFree) {
    return false;
  }
  if (filters.includes("budget") && !isBudget(item.place)) {
    return false;
  }
  return true;
}

export function findPlaces(places: PlaceItem[], search: PlaceSearch): SectionPlace[] {
  const result: SectionPlace[] = [];
  for (const place of places) {
    if (matchesQuery(place, search.query) && matchesCategory(place, search.category)) {
      const item = { place, placeFit: getPlaceFit(place, search.freeMinutes) };
      if (passesFilters(item, search.filters, search.now)) {
        result.push(item);
      }
    }
  }
  return result;
}

function byWalk(a: SectionPlace, b: SectionPlace): number {
  return a.place.walkMinutes - b.place.walkMinutes;
}

function byRecommendation(stepFreeFirst: boolean) {
  return (a: SectionPlace, b: SectionPlace): number => {
    if (stepFreeFirst && a.place.stepFree !== b.place.stepFree) {
      return a.place.stepFree ? -1 : 1;
    }
    const fitDifference = FIT_RANK[a.placeFit.fit] - FIT_RANK[b.placeFit.fit];
    if (fitDifference !== 0) {
      return fitDifference;
    }
    return byWalk(a, b);
  };
}

function routeTitle(gate: string | null): string {
  if (gate) {
    return `On your way to ${gate}`;
  }
  return "On your way to your gate";
}

export function buildSection(id: SectionId, items: SectionPlace[], gate: string | null, needsStepFree: boolean): PlaceSection {
  if (id === "route") {
    const onRoute = items.filter((item) => item.place.onRouteToGate);
    return {
      id,
      title: routeTitle(gate),
      subtitle: "No detour — you pass these anyway",
      items: [...onRoute].sort(byWalk),
    };
  }
  if (id === "recommended") {
    const sorted = [...items].sort(byRecommendation(needsStepFree));
    return {
      id,
      title: "Recommended for you",
      subtitle: "Based on your flight, time and step-free needs",
      items: sorted.slice(0, MAX_RECOMMENDED),
    };
  }
  return {
    id,
    title: "Near you",
    subtitle: null,
    items: [...items].sort(byWalk),
  };
}

export function buildSections(items: SectionPlace[], gate: string | null, needsStepFree: boolean): PlaceSection[] {
  return SECTION_IDS.map((id) => buildSection(id, items, gate, needsStepFree));
}

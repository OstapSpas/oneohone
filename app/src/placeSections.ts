import { CATEGORY_LOOKS } from "@/components/CategoryIcon";
import { getPlaceFit, type Fit, type PlaceFit } from "@/placeFit";
import { isOpenNow, type PlaceItem, type PlaceKind } from "@/places";
import { translate, type TextKey } from "@/i18n/translate";
import type { TFunction } from "@/i18n/useT";

export type FilterId = "open" | "fits" | "step" | "budget";
export type CategoryChoice = PlaceKind | "all";
export type SectionId = "near" | "route" | "recommended" | "popular" | "quiet";

export const FILTER_IDS: FilterId[] = ["open", "fits", "step", "budget"];
export const SECTION_IDS: SectionId[] = ["near", "route", "recommended", "popular", "quiet"];
export const FLIGHT_SECTION_IDS: SectionId[] = ["near", "route", "recommended"];
export const EXPLORE_SECTION_IDS: SectionId[] = ["near", "popular", "quiet"];
export const EXPLORE_FILTER_IDS: FilterId[] = ["open", "step", "budget"];

export const FILTER_LABELS: Record<FilterId, TextKey> = {
  open: "filterOpen",
  fits: "filterFits",
  step: "filterStepFree",
  budget: "filterBudget",
};

const MAX_RECOMMENDED = 5;
const MAX_EXPLORE_SECTION = 8;
const POPULAR_KINDS: PlaceKind[] = ["food", "coffee", "bakery", "shop"];
const QUIET_KINDS: PlaceKind[] = ["lounge", "charge"];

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
  const label = translate("en", CATEGORY_LOOKS[place.kind].label);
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
  const aMinutes = a.place.walkMinutes || Number.MAX_SAFE_INTEGER;
  const bMinutes = b.place.walkMinutes || Number.MAX_SAFE_INTEGER;
  return aMinutes - bMinutes;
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

function byQuietKind(a: SectionPlace, b: SectionPlace): number {
  const kindDifference = QUIET_KINDS.indexOf(a.place.kind) - QUIET_KINDS.indexOf(b.place.kind);
  if (kindDifference !== 0) {
    return kindDifference;
  }
  return byWalk(a, b);
}

function routeTitle(gate: string | null, t: TFunction): string {
  if (gate) {
    return t("sectionRouteGate", { gate });
  }
  return t("sectionRoute");
}

export function buildSection(
  id: SectionId,
  items: SectionPlace[],
  gate: string | null,
  needsStepFree: boolean,
  t: TFunction,
  airport = "",
): PlaceSection {
  if (id === "popular") {
    const popular = items.filter((item) => POPULAR_KINDS.includes(item.place.kind));
    return {
      id,
      title: t("sectionPopular", { airport }),
      subtitle: t("sectionPopularHint"),
      items: [...popular].sort(byWalk).slice(0, MAX_EXPLORE_SECTION),
    };
  }
  if (id === "quiet") {
    const quiet = items.filter((item) => QUIET_KINDS.includes(item.place.kind));
    return {
      id,
      title: t("sectionQuiet"),
      subtitle: t("sectionQuietHint"),
      items: [...quiet].sort(byQuietKind).slice(0, MAX_EXPLORE_SECTION),
    };
  }
  if (id === "route") {
    const onRoute = items.filter((item) => item.place.onRouteToGate);
    return {
      id,
      title: routeTitle(gate, t),
      subtitle: t("sectionRouteHint"),
      items: [...onRoute].sort(byWalk),
    };
  }
  if (id === "recommended") {
    const sorted = [...items].sort(byRecommendation(needsStepFree));
    return {
      id,
      title: t("sectionRecommended"),
      subtitle: t("sectionRecommendedHint"),
      items: sorted.slice(0, MAX_RECOMMENDED),
    };
  }
  return {
    id,
    title: t("sectionNear"),
    subtitle: null,
    items: [...items].sort(byWalk),
  };
}

export function buildSections(items: SectionPlace[], gate: string | null, needsStepFree: boolean, t: TFunction): PlaceSection[] {
  return FLIGHT_SECTION_IDS.map((id) => buildSection(id, items, gate, needsStepFree, t));
}

export function buildExploreSections(items: SectionPlace[], airport: string, needsStepFree: boolean, t: TFunction): PlaceSection[] {
  return EXPLORE_SECTION_IDS.map((id) => buildSection(id, items, null, needsStepFree, t, airport));
}

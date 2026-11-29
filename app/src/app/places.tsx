import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { isServerUnreachable } from "@/api";
import colors from "@/colors";
import { CategoryPicker } from "@/components/CategoryPicker";
import { CATEGORY_LOOKS } from "@/components/CategoryIcon";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon } from "@/components/Icon";
import { SectionSubtitle } from "@/components/PlaceSectionRow";
import { PlaceCard } from "@/components/PlaceCard";
import { ServerError } from "@/components/ServerError";
import { loadPlaceItems, normalizedName, type PlaceItem, type PlaceKind } from "@/places";
import {
  buildSection,
  FILTER_IDS,
  findPlaces,
  SECTION_IDS,
  type CategoryChoice,
  type FilterId,
  type SectionId,
} from "@/placeSections";
import { openMap } from "@/navigation";
import { useStore } from "@/store";
import { useNow } from "@/useNow";
import { useT } from "@/i18n/useT";


type PlacesParams = {
  section?: string;
  query?: string;
  category?: string;
  filters?: string;
  free?: string;
  facility?: string;
};

function readSection(value: string | undefined): SectionId {
  const found = SECTION_IDS.find((id) => id === value);
  return found ?? "near";
}

function readFilters(value: string | undefined): FilterId[] {
  if (!value) {
    return [];
  }
  const parts = value.split(",");
  return FILTER_IDS.filter((id) => parts.includes(id));
}

function readCategory(value: string | undefined): CategoryChoice {
  const kinds = Object.keys(CATEGORY_LOOKS) as PlaceKind[];
  const found = kinds.find((kind) => kind === value);
  return found ?? "all";
}

function readMinutes(value: string | undefined): number {
  const minutes = Number(value);
  if (Number.isNaN(minutes)) {
    return 0;
  }
  return minutes;
}

function isGroupedFacility(kind: PlaceKind): boolean {
  return kind === "wc" || kind === "assist";
}

function byRouteDistance(a: PlaceItem, b: PlaceItem): number {
  return (a.routeDistance ?? Number.MAX_VALUE) - (b.routeDistance ?? Number.MAX_VALUE);
}

function uniquePlaces(places: PlaceItem[]): PlaceItem[] {
  const ids = new Set<string>();
  const mapIds = new Set<string>();
  const locations = new Set<string>();
  return places.filter((place) => {
    const location = place.location;
    const id = location?.map_place_id ?? place.id;
    const point = location?.lat != null && location.lon != null
      ? [location.lat, location.lon]
      : [location?.x, location?.y];
    const locationKey = location && point.every(Number.isFinite)
      ? JSON.stringify([place.kind, normalizedName(place.name), location.floor, ...point])
      : null;
    if (ids.has(place.id) || mapIds.has(id) || (locationKey && locations.has(locationKey))) return false;
    ids.add(place.id);
    mapIds.add(id);
    if (locationKey) locations.add(locationKey);
    return true;
  });
}

export default function PlacesScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const params = useLocalSearchParams<PlacesParams>();
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const { airport, position } = useStore((state) => state.navigation);
  const exploreAirport = useStore((state) => state.exploreAirport);
  const ticket = useStore((state) => state.ticket);

  const needsStepFree = needs.includes("wheelchair");
  const gate = flight?.gate ?? null;
  const exploreIata = !ticket && exploreAirport ? exploreAirport.iata : null;

  const targetAirport = exploreIata ?? airport;
  const recommendationGate = exploreIata ? null : gate;
  const [placeItems, setPlaceItems] = useState<PlaceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadPlaceItems(targetAirport, position, needsStepFree, recommendationGate)
      .then((items) => {
        if (cancelled) return;
        setPlaceItems(items);
        setServerDown(false);
      })
      .catch((error) => {
        if (cancelled) return;
        setPlaceItems([]);
        setServerDown(isServerUnreachable(error));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [targetAirport, position, needsStepFree, recommendationGate, reloadCount]);

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/next");
    }
  }

  function openPlace(placeId: string) {
    openMap({ type: "place", id: placeId });
  }

  const distinctPlaces = uniquePlaces(placeItems);
  const placesByName = new Map<string, PlaceItem[]>();
  for (const place of distinctPlaces) {
    const name = normalizedName(place.name);
    const matches = placesByName.get(name);
    if (matches) matches.push(place);
    else placesByName.set(name, [place]);
  }
  const category = readCategory(params.category);
  const found = findPlaces(distinctPlaces, {
    query: params.query ?? "",
    category,
    filters: readFilters(params.filters),
    freeMinutes: readMinutes(params.free),
    now,
  });
  const section = buildSection(readSection(params.section), found, gate, needsStepFree, t, exploreIata ?? "");

  const groups = new Map<PlaceKind, PlaceItem[]>();
  for (const { place } of section.items) {
    const items = groups.get(place.kind);
    if (items) items.push(place);
    else groups.set(place.kind, [place]);
  }
  const sectionId = readSection(params.section);
  for (const kind of groups.keys()) {
    if (!isGroupedFacility(kind)) continue;
    const members = sectionId === "route" ? section.items : found;
    groups.set(kind, members.map(({ place }) => place).filter((place) => place.kind === kind).sort(byRouteDistance));
  }
  const facilityKind = readCategory(params.facility);
  const facility = facilityKind !== "all" && isGroupedFacility(facilityKind) ? groups.get(facilityKind) : undefined;
  const facilityLabel = facility && facilityKind !== "all" ? t(CATEGORY_LOOKS[facilityKind].label) : null;

  function openFacility(kind: PlaceKind) {
    router.push({ pathname: "/places", params: { ...params, facility: kind } });
  }

  function locationLabel(place: PlaceItem): string | undefined {
    const group = placesByName.get(normalizedName(place.name));
    if (!place.location || !group || group.length < 2) return;
    const { floor, zone, nearbyGate, lat, lon } = place.location;
    const area = t(zone === "landside" ? "zoneLandside" : zone === "airside_schengen" ? "zoneSchengen" : "zoneNonSchengen");
    const level = Number.isFinite(floor) ? t("levelValue", { floor }) : null;
    const peers = group.filter((other) => other !== place && other.location?.floor === floor && other.location.zone === zone);
    let detail = area;
    if (peers.length && nearbyGate && peers.every((other) => other.location?.nearbyGate !== nearbyGate)) {
      detail = t("placeNearGate", { gate: nearbyGate });
    } else if (peers.length && lat != null && lon != null) {
      const latitudes = [lat, ...peers.flatMap((other) => other.location?.lat ?? [])];
      const longitudes = [lon, ...peers.flatMap((other) => other.location?.lon ?? [])];
      const south = Math.min(...latitudes);
      const west = Math.min(...longitudes);
      const latitudeSpan = Math.max(...latitudes) - south;
      const longitudeSpan = Math.max(...longitudes) - west;
      const northSouth = latitudeSpan >= longitudeSpan * Math.cos(lat * Math.PI / 180);
      const span = northSouth ? latitudeSpan : longitudeSpan;
      if (span > 0) {
        const part = northSouth ? (lat - south) / span : (lon - west) / span;
        const direction = part < 1 / 3 ? (northSouth ? "placeSouth" : "placeWest")
          : part > 2 / 3 ? (northSouth ? "placeNorth" : "placeEast") : "placeCentral";
        detail = `${area} · ${t(direction)}`;
      }
    }
    return [detail, level].filter(Boolean).join(" · ");
  }

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }}
    >
      <FadeInUp index={0} className="flex-row items-center gap-2.5">
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel={t("back")}
          className="h-10 w-10 items-center justify-center rounded-full border border-line bg-card active:bg-field"
        >
          <Icon name="back" size={18} strokeWidth={2.4} />
        </Pressable>
        <View className="flex-1">
          <Text className="font-inter-extrabold text-[22px] tracking-[-0.5px] text-ink" numberOfLines={1}>
            {facilityLabel ?? section.title}
          </Text>
          {facilityLabel ? <SectionSubtitle text={t("placeChooseFacilityLocation")} />
            : section.subtitle ? <SectionSubtitle text={section.subtitle} /> : null}
        </View>
      </FadeInUp>

      {loading ? (
        <ActivityIndicator className="my-8" color={colors.blue} />
      ) : (
        <FadeInUp index={1} className="mt-4 gap-2">
          {!facility ? <CategoryPicker selected={category} onSelect={(choice) => router.setParams({ category: choice })} /> : null}
          <View className="w-full max-w-[600px] self-center gap-6">
            {(facility && facilityKind !== "all" ? [[facilityKind, facility] as const] : [...groups]).map(([kind, items]) => {
              const title = t(CATEGORY_LOOKS[kind].label);
              const grouped = !facility && isGroupedFacility(kind) && items.length > 1;
              const photo = items.find((place) => place.imageUrl) ?? items[0];
              const cards = grouped
                ? [{ ...photo, name: title, note: null, hours: null, stepFree: false, walkMinutes: 0 }]
                : items;
              return (
                <View key={kind} className="gap-4">
                  {!facility ? <Text accessibilityRole="header" className="font-inter-bold text-[17px] text-ink">{title}</Text> : null}
                  {cards.filter((_, index) => index % 2 === 0).map((first, row) => (
                    <View key={first.id} className="flex-row gap-3">
                      {[first, cards[row * 2 + 1]].map((item, column) => (
                        <View key={item?.id ?? column} className="min-w-0 flex-1">
                          {item ? (
                            <PlaceCard
                              grid
                              place={item}
                              locationLabel={grouped ? undefined : locationLabel(item)}
                              placeFit={null}
                              onPress={() => grouped ? openFacility(kind) : openPlace(item.id)}
                            />
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              );
            })}
          </View>
          {serverDown ? (
            <View className="my-6">
              <ServerError onRetry={() => setReloadCount(reloadCount + 1)} />
            </View>
          ) : null}
          {!serverDown && section.items.length === 0 ? (
            <Text className="py-6 text-center font-inter-bold text-[16px] text-ink">{t("nothingFits")}</Text>
          ) : null}
        </FadeInUp>
      )}
    </ScrollView>
  );
}

import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getPlaces, getRoute, isServerUnreachable } from "@/api";
import { EASE_OUT } from "@/animation";
import colors from "@/colors";
import { CategoryPicker } from "@/components/CategoryPicker";
import { FadeInUp } from "@/components/FadeInUp";
import { FilterChips } from "@/components/FilterChips";
import { Icon } from "@/components/Icon";
import { LanguagePill } from "@/components/LanguagePill";
import { MonoLabel } from "@/components/MonoLabel";
import { PlaceSectionRow } from "@/components/PlaceSectionRow";
import { RouteRow } from "@/components/RouteRow";
import { SearchBar } from "@/components/SearchBar";
import { ServerError } from "@/components/ServerError";
import { minutesUntil, shortDuration, timeOf } from "@/format";
import { loadPlaceItems, type PlaceItem } from "@/places";
import { buildSections, findPlaces, type CategoryChoice, type FilterId, type SectionId } from "@/placeSections";
import { openMap } from "@/navigation";
import { useStore } from "@/store";
import type { Place } from "@/types";
import { useNow } from "@/useNow";

const DEFAULT_START_NODE = "skycourt";
const DEFAULT_START_NAME = "SkyCourt";
const BUFFER_MIN = 15;

interface TimeBudget {
  title: string;
  eat: number;
  walk: number;
}

function timeBudget(minutesToBoarding: number | null, walk: number): TimeBudget {
  if (minutesToBoarding === null) {
    return { title: "Boarding time not set", eat: 0, walk };
  }
  if (minutesToBoarding <= 0) {
    return { title: "Boarding now", eat: 0, walk };
  }
  const free = minutesToBoarding - walk - BUFFER_MIN;
  return { title: `You have ${shortDuration(minutesToBoarding)}`, eat: Math.max(free, 0), walk };
}

function defaultFilters(needsStepFree: boolean): FilterId[] {
  if (needsStepFree) {
    return ["open", "fits", "step"];
  }
  return ["open", "fits"];
}

function locationText(places: Place[], node: string): string {
  if (node === DEFAULT_START_NODE) {
    return `${DEFAULT_START_NAME} · Level 1`;
  }
  const placeAtNode = places.find((place) => place.node_id === node);
  if (!placeAtNode) {
    return `${DEFAULT_START_NAME} · Level 1`;
  }
  return `${placeAtNode.name} · Level ${placeAtNode.floor}`;
}

function BudgetBar({ budget }: { budget: TimeBudget }) {
  const grow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(grow, { toValue: 1, duration: 900, delay: 400, easing: EASE_OUT, useNativeDriver: false }).start();
  }, [grow]);

  return (
    <View className="mt-3">
      <Animated.View className="h-2.5 flex-row gap-[3px]" style={{ transformOrigin: "left", transform: [{ scaleX: grow }] }}>
        {budget.eat > 0 ? <View className="rounded-full bg-blue" style={{ flex: budget.eat }} /> : null}
        <View className="rounded-full bg-gate" style={{ flex: Math.max(budget.walk, 1) }} />
        <View className="rounded-full bg-handle" style={{ flex: BUFFER_MIN }} />
      </Animated.View>
      <View className="mt-1.5 flex-row justify-between">
        {budget.eat > 0 ? (
          <MonoLabel colorClass="text-blue" sizeClass="text-[10px] tracking-[0.8px]">{`Eat & relax ${shortDuration(budget.eat)}`}</MonoLabel>
        ) : null}
        <MonoLabel colorClass="text-sand" sizeClass="text-[10px] tracking-[0.8px]">{`Walk ${shortDuration(budget.walk)}`}</MonoLabel>
        <MonoLabel sizeClass="text-[10px] tracking-[0.8px]">{`Buffer ${shortDuration(BUFFER_MIN)}`}</MonoLabel>
      </View>
    </View>
  );
}

function EmptyPlaces({ onClear }: { onClear: () => void }) {
  return (
    <View className="mt-[22px] items-center gap-1.5 py-6">
      <Text className="font-inter-bold text-[16px] text-ink">Nothing fits right now</Text>
      <Pressable onPress={onClear} accessibilityRole="button" className="px-3 py-1.5 active:opacity-60">
        <Text className="font-inter-bold text-[14px] text-blue">Clear filters</Text>
      </Pressable>
    </View>
  );
}

export default function NextScreen() {
  const insets = useSafeAreaInsets();
  const now = useNow();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const locationNode = useStore((state) => state.locationNode);

  const needsStepFree = needs.includes("wheelchair");
  const startNode = locationNode ?? DEFAULT_START_NODE;
  const gate = flight?.gate ?? null;

  const [rawPlaces, setRawPlaces] = useState<Place[]>([]);
  const [placeItems, setPlaceItems] = useState<PlaceItem[]>([]);
  const [minutesToGate, setMinutesToGate] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryChoice>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<FilterId[]>(() => defaultFilters(needsStepFree));

  useEffect(() => {
    getPlaces()
      .then(setRawPlaces)
      .catch(() => setRawPlaces([]));
  }, []);

  useEffect(() => {
    setLoading(true);
    loadPlaceItems(startNode, needsStepFree, gate)
      .then((items) => {
        setPlaceItems(items);
        setServerDown(false);
      })
      .catch((error) => {
        setPlaceItems([]);
        setServerDown(isServerUnreachable(error));
      })
      .finally(() => setLoading(false));
  }, [startNode, needsStepFree, gate, reloadCount]);

  useEffect(() => {
    if (!gate) {
      setMinutesToGate(null);
      return;
    }
    getRoute(startNode, `gate_${gate.toLowerCase()}`, needsStepFree)
      .then((route) => setMinutesToGate(Math.round(route.minutes)))
      .catch(() => setMinutesToGate(null));
  }, [startNode, gate, needsStepFree]);

  function toggleFilter(id: FilterId) {
    if (filters.includes(id)) {
      setFilters(filters.filter((filter) => filter !== id));
    } else {
      setFilters([...filters, id]);
    }
  }

  function clearFilters() {
    setFilters([]);
    setQuery("");
    setCategory("all");
  }

  function openPlace(placeId: string) {
    openMap({ type: "place", id: placeId });
  }

  function openSection(sectionId: SectionId, freeMinutes: number) {
    router.push({
      pathname: "/places",
      params: { section: sectionId, query, category, filters: filters.join(","), free: String(freeMinutes) },
    });
  }

  if (!ticket) {
    return null;
  }

  const minutesToBoarding = minutesUntil(flight?.boarding_start, now);
  const budget = timeBudget(minutesToBoarding, minutesToGate ?? 0);
  const showBar = minutesToBoarding !== null && minutesToBoarding > 0;
  const subtitleParts = [`Boarding ${timeOf(flight?.boarding_start)}`];
  if (gate) {
    subtitleParts.push(`Gate ${gate}`);
  }

  const found = findPlaces(placeItems, { query, category, filters, freeMinutes: budget.eat, now });
  const sections = buildSections(found, gate, needsStepFree).filter((section) => section.items.length > 0);

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 24 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <FadeInUp index={0} className="flex-row items-center justify-between">
        <View className="h-9 flex-row items-center gap-[7px] rounded-full border border-line bg-card pl-2.5 pr-3">
          <Icon name="pin" color="blue" size={16} />
          <MonoLabel colorClass="text-ink" sizeClass="text-[11px] tracking-[1px]">
            {locationText(rawPlaces, startNode)}
          </MonoLabel>
          <Icon name="chevronDown" color="muted" size={12} strokeWidth={2.5} />
        </View>
        <LanguagePill />
      </FadeInUp>

      <FadeInUp index={1} className="mt-4">
        <Text className="font-inter-extrabold text-[30px] leading-[32px] tracking-[-0.8px] text-ink">{budget.title}</Text>
        <Text className="mt-[5px] font-inter text-[15px] text-text2">{subtitleParts.join(" · ")}</Text>
      </FadeInUp>

      {showBar ? (
        <FadeInUp index={2}>
          <BudgetBar budget={budget} />
        </FadeInUp>
      ) : null}

      {gate ? (
        <FadeInUp index={2} className="mt-3">
          <RouteRow gate={gate} minutes={minutesToGate} viaLift={needsStepFree} onPress={() => openMap({ type: "gate", id: gate })} />
        </FadeInUp>
      ) : null}

      <FadeInUp index={3} className="mt-4">
        <SearchBar
          query={query}
          onChangeQuery={setQuery}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen(!filtersOpen)}
        />
        {filtersOpen ? <FilterChips active={filters} onToggle={toggleFilter} /> : null}
      </FadeInUp>

      <FadeInUp index={4} className="mt-3">
        <CategoryPicker selected={category} onSelect={setCategory} />
      </FadeInUp>

      {loading ? <ActivityIndicator className="my-8" color={colors.blue} /> : null}

      {!loading && serverDown ? (
        <View className="my-8">
          <ServerError onRetry={() => setReloadCount(reloadCount + 1)} />
        </View>
      ) : null}

      {!loading && !serverDown && sections.length === 0 ? <EmptyPlaces onClear={clearFilters} /> : null}

      {!loading
        ? sections.map((section, position) => (
            <FadeInUp key={section.id} index={5 + position} className="mt-[22px]">
              <PlaceSectionRow
                section={section}
                onSeeAll={() => openSection(section.id, budget.eat)}
                onOpenPlace={openPlace}
              />
            </FadeInUp>
          ))
        : null}
    </ScrollView>
  );
}

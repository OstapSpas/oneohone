import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getAirportPlaces, getAirportRoute, isServerUnreachable } from "@/api";
import { EASE_OUT } from "@/animation";
import colors from "@/colors";
import { CategoryPicker } from "@/components/CategoryPicker";
import { EmptyPlaces } from "@/components/EmptyPlaces";
import { ExploreNextView } from "@/components/ExploreNextView";
import { FadeInUp } from "@/components/FadeInUp";
import { FilterChips } from "@/components/FilterChips";
import { LanguagePill, TAB_PILL_HEIGHT } from "@/components/LanguagePill";
import { LocationPill } from "@/components/LocationPill";
import { MonoLabel } from "@/components/MonoLabel";
import { PlaceSectionRow } from "@/components/PlaceSectionRow";
import { RouteRow } from "@/components/RouteRow";
import { SearchBar } from "@/components/SearchBar";
import { ServerError } from "@/components/ServerError";
import { minutesUntil, shortDuration, timeOf } from "@/format";
import { isPositionFresh } from "@/position";
import { isUsableMapRoute, loadPlaceItems, resolveMapPlace, type PlaceItem } from "@/places";
import { buildSections, findPlaces, type CategoryChoice, type FilterId, type SectionId } from "@/placeSections";
import { openMap } from "@/navigation";
import { useStore } from "@/store";
import { useNow } from "@/useNow";
import { useT, type TFunction } from "@/i18n/useT";

const BUFFER_MIN = 15;

interface TimeBudget {
  title: string;
  eat: number;
  walk: number | null;
}

function timeBudget(minutesToBoarding: number | null, walk: number | null, t: TFunction): TimeBudget {
  if (minutesToBoarding === null) {
    return { title: t("boardingNotSet"), eat: 0, walk };
  }
  if (minutesToBoarding <= 0) {
    return { title: t("boardingNow"), eat: 0, walk };
  }
  const free = walk === null ? 0 : minutesToBoarding - walk - BUFFER_MIN;
  return { title: t("youHave", { time: shortDuration(minutesToBoarding) }), eat: Math.max(free, 0), walk };
}

function defaultFilters(needsStepFree: boolean): FilterId[] {
  if (needsStepFree) {
    return ["open", "step"];
  }
  return ["open"];
}

function BudgetBar({ budget }: { budget: TimeBudget }) {
  const t = useT();
  const grow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(grow, { toValue: 1, duration: 900, delay: 400, easing: EASE_OUT, useNativeDriver: false }).start();
  }, [grow]);

  return (
    <View className="mt-3">
      <Animated.View className="h-2.5 flex-row gap-[3px]" style={{ transformOrigin: "left", transform: [{ scaleX: grow }] }}>
        {budget.eat > 0 ? <View className="rounded-full bg-blue" style={{ flex: budget.eat }} /> : null}
        {budget.walk !== null && budget.walk > 0 ? <View className="rounded-full bg-gate" style={{ flex: budget.walk }} /> : null}
        <View className="rounded-full bg-handle" style={{ flex: BUFFER_MIN }} />
      </Animated.View>
      <View className="mt-1.5 flex-row justify-between">
        {budget.eat > 0 ? (
          <MonoLabel colorClass="text-blue" sizeClass="text-[10px] tracking-[0.8px]">{t("eatRelax", { time: shortDuration(budget.eat) })}</MonoLabel>
        ) : null}
        {budget.walk !== null ? (
          <MonoLabel colorClass="text-sand" sizeClass="text-[10px] tracking-[0.8px]">{t("walkTime", { time: shortDuration(budget.walk) })}</MonoLabel>
        ) : null}
        <MonoLabel sizeClass="text-[10px] tracking-[0.8px]">{t("bufferTime", { time: shortDuration(BUFFER_MIN) })}</MonoLabel>
      </View>
    </View>
  );
}

function FlightNext() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const { airport, position } = useStore((state) => state.navigation);

  const needsStepFree = needs.includes("wheelchair");
  const gate = flight?.gate ?? null;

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
    let cancelled = false;
    setLoading(true);
    loadPlaceItems(airport, position, needsStepFree, gate)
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
  }, [airport, position, needsStepFree, gate, reloadCount]);

  useEffect(() => {
    setMinutesToGate(null);
    if (!gate || !position || !isPositionFresh(position)) return;
    let cancelled = false;
    getAirportPlaces(airport)
      .then(async (places) => {
        const target = resolveMapPlace(places, `gate_${gate.toLowerCase()}`) ?? resolveMapPlace(places, gate);
        if (!target || cancelled) return;
        const route = await getAirportRoute(position.nodeId, target.id, needsStepFree, airport, position);
        if (!cancelled && isUsableMapRoute(route, position, target)) {
          setMinutesToGate(route.distance_m > 0 ? Math.max(1, Math.round(route.minutes)) : 0);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [airport, position, gate, needsStepFree]);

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
  const budget = timeBudget(minutesToBoarding, minutesToGate, t);
  const showBar = minutesToBoarding !== null && minutesToBoarding > 0 && minutesToGate !== null;
  const subtitleParts = [t("boardingAt", { time: timeOf(flight?.boarding_start) })];
  if (gate) {
    subtitleParts.push(t("gateValue", { gate }));
  }

  const found = findPlaces(placeItems, { query, category, filters, freeMinutes: budget.eat, now });
  const sections = buildSections(found, gate, needsStepFree, t).filter((section) => section.items.length > 0);

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 24 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <FadeInUp index={0} className="flex-row items-center justify-between">
        <LocationPill />
        <LanguagePill height={TAB_PILL_HEIGHT} />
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

export default function NextScreen() {
  const ticket = useStore((state) => state.ticket);
  const exploreAirport = useStore((state) => state.exploreAirport);

  if (!ticket && exploreAirport) {
    return <ExploreNextView airport={exploreAirport} />;
  }

  return <FlightNext />;
}

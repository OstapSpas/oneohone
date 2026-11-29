import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { isServerUnreachable } from "@/api";
import colors from "@/colors";
import { CategoryPicker } from "@/components/CategoryPicker";
import { EmptyPlaces } from "@/components/EmptyPlaces";
import { ExploreAirportPill } from "@/components/ExploreAirportPill";
import { FadeInUp } from "@/components/FadeInUp";
import { FilterChips } from "@/components/FilterChips";
import { Icon } from "@/components/Icon";
import { LanguagePill, TAB_PILL_HEIGHT } from "@/components/LanguagePill";
import { MonoLabel } from "@/components/MonoLabel";
import { PlaceSectionRow } from "@/components/PlaceSectionRow";
import { PressScale } from "@/components/PressScale";
import { SearchBar } from "@/components/SearchBar";
import { ServerError } from "@/components/ServerError";
import { loadPlaceItems, type PlaceItem } from "@/places";
import { buildExploreSections, EXPLORE_FILTER_IDS, findPlaces, type CategoryChoice, type FilterId, type SectionId } from "@/placeSections";
import { openMap } from "@/navigation";
import { useStore, type ExploreAirport } from "@/store";
import { useNow } from "@/useNow";
import { useT } from "@/i18n/useT";


function defaultFilters(needsStepFree: boolean): FilterId[] {
  if (needsStepFree) {
    return ["open", "step"];
  }
  return ["open"];
}

function AddFlightCard() {
  const t = useT();
  return (
    <PressScale
      scale={0.98}
      onPress={() => router.push("/onboarding")}
      accessibilityLabel={t("flyingTodayAddFlight")}
      className="flex-row items-center gap-3 rounded-[18px] border border-blue-light bg-blue-soft px-3.5 py-3"
    >
      <View className="h-[38px] w-[38px] items-center justify-center rounded-xl bg-blue">
        <Icon name="plus" color="white" size={18} strokeWidth={2.4} />
      </View>
      <View className="flex-1">
        <Text className="font-inter-bold text-[14.5px] text-ink">{t("flyingTodayAddFlight")}</Text>
        <Text className="font-inter text-[12.5px] text-text2">{t("flyingTodayHint")}</Text>
      </View>
      <Icon name="chevronRight" color="blue" size={18} strokeWidth={2.4} />
    </PressScale>
  );
}

interface ExploreNextViewProps {
  airport: ExploreAirport;
}

export function ExploreNextView({ airport }: ExploreNextViewProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const needs = useStore((state) => state.needs);
  const { position } = useStore((state) => state.navigation);

  const needsStepFree = needs.includes("wheelchair");

  const [placeItems, setPlaceItems] = useState<PlaceItem[]>([]);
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
    loadPlaceItems(airport.iata, position, needsStepFree)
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
  }, [airport.iata, position, needsStepFree, reloadCount]);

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

  function openSection(sectionId: SectionId) {
    router.push({
      pathname: "/places",
      params: { section: sectionId, query, category, filters: filters.join(","), free: "0" },
    });
  }

  const found = findPlaces(placeItems, { query, category, filters, freeMinutes: 0, now });
  const sections = buildExploreSections(found, airport.iata, needsStepFree, t).filter((section) => section.items.length > 0);

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 24 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <FadeInUp index={0} className="flex-row items-center justify-between gap-2">
        <ExploreAirportPill label={`${airport.iata} · ${airport.city}`} />
        <LanguagePill height={TAB_PILL_HEIGHT} />
      </FadeInUp>

      <FadeInUp index={1} className="mt-4">
        <MonoLabel colorClass="text-blue">{t("exploringNoTicket")}</MonoLabel>
        <Text className="mt-1.5 font-inter-extrabold text-[30px] leading-[33px] tracking-[-0.8px] text-ink">
          {t("exploreCityAirport", { city: airport.city })}
        </Text>
        <Text className="mt-1.5 font-inter text-[15px] text-text2">{t("exploreSubtitle")}</Text>
      </FadeInUp>

      <FadeInUp index={2} className="mt-3.5">
        <AddFlightCard />
      </FadeInUp>

      <FadeInUp index={3} className="mt-4">
        <SearchBar
          query={query}
          onChangeQuery={setQuery}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen(!filtersOpen)}
        />
        {filtersOpen ? <FilterChips active={filters} onToggle={toggleFilter} ids={EXPLORE_FILTER_IDS} /> : null}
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
                showFit={false}
                onSeeAll={() => openSection(section.id)}
                onOpenPlace={openPlace}
              />
            </FadeInUp>
          ))
        : null}
    </ScrollView>
  );
}

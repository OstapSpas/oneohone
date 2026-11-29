import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { isServerUnreachable } from "@/api";
import colors from "@/colors";
import { CATEGORY_LOOKS } from "@/components/CategoryIcon";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon } from "@/components/Icon";
import { SectionSubtitle } from "@/components/PlaceSectionRow";
import { PlaceRow } from "@/components/PlaceRow";
import { ServerError } from "@/components/ServerError";
import { loadExplorePlaceItems, loadPlaceItems, type PlaceItem, type PlaceKind } from "@/places";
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

const DEFAULT_START_NODE = "skycourt";

type PlacesParams = {
  section?: string;
  query?: string;
  category?: string;
  filters?: string;
  free?: string;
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

export default function PlacesScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const params = useLocalSearchParams<PlacesParams>();
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const locationNode = useStore((state) => state.locationNode);
  const exploreAirport = useStore((state) => state.exploreAirport);
  const ticket = useStore((state) => state.ticket);

  const needsStepFree = needs.includes("wheelchair");
  const startNode = locationNode ?? DEFAULT_START_NODE;
  const gate = flight?.gate ?? null;
  const exploreIata = !ticket && exploreAirport ? exploreAirport.iata : null;

  const [placeItems, setPlaceItems] = useState<PlaceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    setLoading(true);
    const request = exploreIata ? loadExplorePlaceItems(exploreIata, startNode, needsStepFree) : loadPlaceItems(startNode, needsStepFree, gate);
    request
      .then((items) => {
        setPlaceItems(items);
        setServerDown(false);
      })
      .catch((error) => {
        setPlaceItems([]);
        setServerDown(isServerUnreachable(error));
      })
      .finally(() => setLoading(false));
  }, [startNode, needsStepFree, gate, exploreIata, reloadCount]);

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

  const found = findPlaces(placeItems, {
    query: params.query ?? "",
    category: readCategory(params.category),
    filters: readFilters(params.filters),
    freeMinutes: readMinutes(params.free),
    now,
  });
  const section = buildSection(readSection(params.section), found, gate, needsStepFree, t, exploreIata ?? "");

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
            {section.title}
          </Text>
          {section.subtitle ? <SectionSubtitle text={section.subtitle} /> : null}
        </View>
      </FadeInUp>

      {loading ? (
        <ActivityIndicator className="my-8" color={colors.blue} />
      ) : (
        <FadeInUp index={1} className="mt-4 gap-2">
          {section.items.map((item) => (
            <PlaceRow key={item.place.id} place={item.place} onPress={() => openPlace(item.place.id)} />
          ))}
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

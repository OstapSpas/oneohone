import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getPlaces, getRoute } from "@/api";
import { EASE_OUT } from "@/animation";
import colors from "@/colors";
import { Button } from "@/components/Button";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon } from "@/components/Icon";
import { LanguagePill } from "@/components/LanguagePill";
import { MiniMapCard } from "@/components/MiniMapCard";
import { MonoLabel } from "@/components/MonoLabel";
import { categoryLook, PlaceRow } from "@/components/PlaceRow";
import { minutesUntil, shortDuration, timeOf } from "@/format";
import { useStore } from "@/store";
import type { Place, PlaceCategory } from "@/types";

const DEFAULT_START_NODE = "skycourt";
const DEFAULT_START_NAME = "SkyCourt";
const FOOD_CATEGORIES: PlaceCategory[] = ["food", "cafe"];
const PLACES_TO_SHOW = 3;
const BUFFER_MIN = 15;

interface Service {
  label: string;
  categories: PlaceCategory[];
}

const SERVICES: Service[] = [
  { label: "Assistance", categories: ["prm_assist"] },
  { label: "Food", categories: ["food", "cafe"] },
  { label: "Pharmacy", categories: ["pharmacy"] },
  { label: "Toilets", categories: ["toilet"] },
  { label: "Luggage", categories: ["luggage_storage"] },
];

interface NearbyPlace {
  place: Place;
  minutes: number;
}

interface TimeBudget {
  title: string;
  advice: string;
  eat: number;
  walk: number;
}

function timeBudget(minutesToBoarding: number | null, walk: number): TimeBudget {
  if (minutesToBoarding === null) {
    return { title: "Boarding time not set", advice: "check the screens", eat: 0, walk };
  }
  if (minutesToBoarding <= 0) {
    return { title: "Boarding now", advice: "head to your gate", eat: 0, walk };
  }
  const free = minutesToBoarding - walk - BUFFER_MIN;
  let advice = "head to your gate";
  if (free >= 30) {
    advice = "time to eat";
  } else if (free > 0) {
    advice = "grab something quick";
  }
  return { title: `You have ${shortDuration(minutesToBoarding)}`, advice, eat: Math.max(free, 0), walk };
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

async function loadNearbyFood(places: Place[], startNode: string, accessible: boolean): Promise<NearbyPlace[]> {
  const foodPlaces = places.filter((place) => FOOD_CATEGORIES.includes(place.category));
  const nearby: NearbyPlace[] = [];
  for (const place of foodPlaces) {
    const route = await getRoute(startNode, place.id, accessible);
    nearby.push({ place, minutes: route.minutes });
  }
  nearby.sort((a, b) => a.minutes - b.minutes);
  return nearby.slice(0, PLACES_TO_SHOW);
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

function ServiceTile({ service, onPress }: { service: Service; onPress: () => void }) {
  const look = categoryLook(service.categories[0]);
  const isToilet = service.categories[0] === "toilet";
  return (
    <Button variant="white" width={78} height={86} radius={20} oneLayer onPress={onPress} accessibilityLabel={service.label}>
      <View className="flex-1 items-center justify-center gap-[7px]">
        <View className={`h-[38px] w-[38px] items-center justify-center rounded-[13px] ${look.boxClass}`}>
          {isToilet ? <Text className="font-mono text-[12px] text-blue">WC</Text> : <Icon name={look.icon} color={look.color} size={20} />}
        </View>
        <Text className="font-inter-semibold text-[12px] text-ink">{service.label}</Text>
      </View>
    </Button>
  );
}

export default function NextScreen() {
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const locationNode = useStore((state) => state.locationNode);

  const [places, setPlaces] = useState<Place[]>([]);
  const [nearby, setNearby] = useState<NearbyPlace[]>([]);
  const [minutesToGate, setMinutesToGate] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const startNode = locationNode ?? DEFAULT_START_NODE;
  const accessible = needs.includes("wheelchair");
  const gate = flight?.gate ?? null;

  useEffect(() => {
    setLoading(true);
    getPlaces()
      .then(async (allPlaces) => {
        setPlaces(allPlaces);
        setNearby(await loadNearbyFood(allPlaces, startNode, accessible));
      })
      .catch(() => setNearby([]))
      .finally(() => setLoading(false));
  }, [startNode, accessible]);

  useEffect(() => {
    if (!gate) {
      setMinutesToGate(null);
      return;
    }
    getRoute(startNode, `gate_${gate.toLowerCase()}`, accessible)
      .then((route) => setMinutesToGate(Math.round(route.minutes)))
      .catch(() => setMinutesToGate(null));
  }, [startNode, gate, accessible]);

  function showPlacesOnMap(ids: string[]) {
    router.navigate({ pathname: "/map", params: { places: ids.join(",") } });
  }

  function openService(service: Service) {
    const ids = places.filter((place) => service.categories.includes(place.category)).map((place) => place.id);
    showPlacesOnMap(ids);
  }

  if (!ticket) {
    return null;
  }

  const budget = timeBudget(minutesUntil(flight?.boarding_start), minutesToGate ?? 0);
  const subtitleParts = [`Boarding ${timeOf(flight?.boarding_start)}`];
  if (gate) {
    subtitleParts.push(`Gate ${gate}`);
  }
  subtitleParts.push(budget.advice);
  const showBar = minutesUntil(flight?.boarding_start) !== null && budget.title !== "Boarding now";

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 24 }}
    >
      <FadeInUp index={0} className="flex-row items-center justify-between">
        <View className="h-9 flex-row items-center gap-[7px] rounded-full border border-line bg-card pl-2.5 pr-3">
          <Icon name="pin" color="blue" size={16} />
          <MonoLabel colorClass="text-ink" sizeClass="text-[11px] tracking-[1px]">
            {locationText(places, startNode)}
          </MonoLabel>
          <Icon name="chevronDown" color="muted" size={12} strokeWidth={2.5} />
        </View>
        <LanguagePill />
      </FadeInUp>

      <FadeInUp index={1} className="mt-[18px]">
        <Text className="font-inter-extrabold text-[32px] leading-[34px] tracking-[-0.8px] text-ink">{budget.title}</Text>
        <Text className="mt-1.5 font-inter text-[15px] text-text2">{subtitleParts.join(" · ")}</Text>
      </FadeInUp>

      {showBar ? (
        <FadeInUp index={2}>
          <BudgetBar budget={budget} />
        </FadeInUp>
      ) : null}

      <FadeInUp index={3} className="mt-3.5">
        <MiniMapCard gate={gate} minutesToGate={minutesToGate} stepFree={accessible} onPress={() => router.navigate("/map")} />
      </FadeInUp>

      <FadeInUp index={4} className="mt-[18px]">
        <MonoLabel>Services</MonoLabel>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mt-2.5" contentContainerClassName="gap-2.5 px-5">
          {SERVICES.map((service) => (
            <ServiceTile key={service.label} service={service} onPress={() => openService(service)} />
          ))}
        </ScrollView>
      </FadeInUp>

      <FadeInUp index={5} className="mt-2">
        <View className="flex-row items-baseline justify-between">
          <MonoLabel>Near you</MonoLabel>
          <Text
            onPress={() => showPlacesOnMap(nearby.map((item) => item.place.id))}
            className="font-inter-bold text-[13px] text-blue"
            suppressHighlighting
          >
            See all
          </Text>
        </View>
        {loading ? (
          <ActivityIndicator className="my-6" color={colors.blue} />
        ) : (
          <View className="mt-2.5 gap-2">
            {nearby.map((item) => (
              <PlaceRow
                key={item.place.id}
                place={item.place}
                minutes={item.minutes}
                onPress={() => router.navigate({ pathname: "/map", params: { routeTo: item.place.id } })}
              />
            ))}
            {nearby.length === 0 ? <Text className="font-inter text-[14px] text-muted">No places found nearby.</Text> : null}
          </View>
        )}
      </FadeInUp>
    </ScrollView>
  );
}

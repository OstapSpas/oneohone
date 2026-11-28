import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getPlaces, getRoute } from "@/api";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { MiniMapCard } from "@/components/MiniMapCard";
import { PlaceRow } from "@/components/PlaceRow";
import { QuickQuestions } from "@/components/QuickQuestions";
import { SectionLabel } from "@/components/SectionLabel";
import { flightNumber, formatDuration, minutesUntil, timeOf } from "@/format";
import { useStore } from "@/store";
import type { Place } from "@/types";

const DEFAULT_START_NODE = "skycourt";
const DEFAULT_START_NAME = "SkyCourt";
const FOOD_CATEGORIES = ["food", "cafe"];
const PLACES_TO_SHOW = 3;

interface NearbyPlace {
  place: Place;
  minutes: number;
}

interface TimeAdvice {
  title: string;
  relaxed: boolean;
}

function timeAdvice(minutesToBoarding: number | null): TimeAdvice {
  if (minutesToBoarding === null) {
    return { title: "Boarding time is not announced yet", relaxed: true };
  }
  if (minutesToBoarding <= 15) {
    return { title: "Head to your gate now", relaxed: false };
  }
  if (minutesToBoarding <= 45) {
    return { title: `${formatDuration(minutesToBoarding)} left — grab something quick`, relaxed: true };
  }
  return { title: `You have ${formatDuration(minutesToBoarding)} — time to eat`, relaxed: true };
}

interface NearbyResult {
  nearby: NearbyPlace[];
  locationName: string;
}

function findLocationName(places: Place[], node: string): string {
  if (node === DEFAULT_START_NODE) {
    return DEFAULT_START_NAME;
  }
  const placeAtNode = places.find((place) => place.node_id === node);
  if (placeAtNode) {
    return placeAtNode.name;
  }
  return DEFAULT_START_NAME;
}

async function loadNearbyFood(startNode: string, accessible: boolean): Promise<NearbyResult> {
  const places = await getPlaces();
  const foodPlaces = places.filter((place) => FOOD_CATEGORIES.includes(place.category));
  const nearby: NearbyPlace[] = [];
  for (const place of foodPlaces) {
    const route = await getRoute(startNode, place.id, accessible);
    nearby.push({ place, minutes: route.minutes });
  }
  nearby.sort((a, b) => a.minutes - b.minutes);
  return {
    nearby: nearby.slice(0, PLACES_TO_SHOW),
    locationName: findLocationName(places, startNode),
  };
}

export default function NextScreen() {
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const locationNode = useStore((state) => state.locationNode);
  const askBuddy = useStore((state) => state.askBuddy);

  const [nearby, setNearby] = useState<NearbyPlace[]>([]);
  const [locationName, setLocationName] = useState(DEFAULT_START_NAME);
  const [minutesToGate, setMinutesToGate] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const startNode = locationNode ?? DEFAULT_START_NODE;
  const accessible = needs.includes("wheelchair");
  const gate = flight?.gate ?? null;

  useEffect(() => {
    setLoading(true);
    loadNearbyFood(startNode, accessible)
      .then((result) => {
        setNearby(result.nearby);
        setLocationName(result.locationName);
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

  function askQuestion(question: string) {
    askBuddy(question);
    router.push("/chat");
  }

  function openFoodOnMap() {
    const ids = nearby.map((item) => item.place.id).join(",");
    router.navigate({ pathname: "/map", params: { places: ids } });
  }

  if (!ticket) {
    return null;
  }

  const advice = timeAdvice(minutesUntil(flight?.boarding_start));
  const subtitleParts = [flightNumber(ticket.flight_iata)];
  if (gate) {
    subtitleParts.push(`gate ${gate}`);
  }
  subtitleParts.push(`boarding ${timeOf(flight?.boarding_start)}`);

  let gateLine = "";
  if (gate && minutesToGate !== null) {
    gateLine = `To gate ${gate} ≈ ${minutesToGate} min${accessible ? " (step-free)" : ""}`;
  }

  return (
    <ScrollView
      className="flex-1 bg-surface"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: 120 }}
    >
      <Text className="text-4xl font-bold text-ink">What's next?</Text>
      <Text className="mt-1 text-base text-muted">{subtitleParts.join(" · ")}</Text>

      <Card className="mt-5 flex-row items-center gap-4">
        <View className={`h-14 w-14 items-center justify-center rounded-2xl ${advice.relaxed ? "bg-warning-soft" : "bg-danger-soft"}`}>
          <Icon name={advice.relaxed ? "coffee" : "plane"} color={advice.relaxed ? "warning" : "danger"} size={28} />
        </View>
        <View className="flex-1">
          <Text className="text-xl font-bold text-ink">{advice.title}</Text>
          {gateLine ? <Text className="text-base text-muted">{gateLine}</Text> : null}
        </View>
      </Card>

      <View className="mt-6 flex-row items-center justify-between">
        <SectionLabel title="Near you" />
        <Pressable onPress={openFoodOnMap}>
          <Text className="mb-3 text-base font-semibold text-primary">See all on map</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator className="my-6" />
      ) : (
        <View className="gap-3">
          {nearby.map((item) => (
            <PlaceRow
              key={item.place.id}
              place={item.place}
              minutes={item.minutes}
              onPress={() => router.navigate({ pathname: "/map", params: { routeTo: item.place.id } })}
            />
          ))}
          {nearby.length === 0 ? <Text className="text-base text-muted">No places found nearby.</Text> : null}
        </View>
      )}

      <View className="mt-6">
        <SectionLabel title="Quick questions" />
        <QuickQuestions onAsk={askQuestion} />
      </View>

      <View className="mt-6">
        <MiniMapCard locationName={locationName} onPress={() => router.navigate("/map")} />
      </View>
    </ScrollView>
  );
}

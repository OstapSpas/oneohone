import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { getAirportPlaces, getAirportRoute, getNearestNode, getPlaces } from "@/api";
import { AirportMap, type MapPosition } from "@/components/AirportMap";
import { Icon } from "@/components/Icon";
import { useTopPadding } from "@/hooks";
import { useStore } from "@/store";
import type { Place, Route } from "@/types";

const AIRPORT = "BUD";

function splitIds(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value.split(",").filter(Boolean);
}

export default function MapScreen() {
  const topPadding = useTopPadding(24);
  const params = useLocalSearchParams<{ places?: string; routeTo?: string }>();

  const needs = useStore((state) => state.needs);
  const locationNode = useStore((state) => state.locationNode);
  const setLocationNode = useStore((state) => state.setLocationNode);

  const [places, setPlaces] = useState<Place[]>([]);
  const [route, setRoute] = useState<Route | null>(null);
  const [current, setCurrent] = useState<MapPosition | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [is3D, setIs3D] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const needsWheelchair = needs.includes("wheelchair");

  const requestedIds = useMemo(() => {
    const ids = splitIds(params.places);
    if (params.routeTo) {
      ids.push(params.routeTo);
    }
    return ids;
  }, [params.places, params.routeTo]);

  // Місця з реального пакета аеропорту (lat/lon), з відкатом на старий контракт.
  useEffect(() => {
    let cancelled = false;
    getAirportPlaces(AIRPORT)
      .then((items) => {
        if (!cancelled) {
          setPlaces(items);
        }
      })
      .catch(() =>
        getPlaces().then((items) => {
          if (!cancelled) {
            setPlaces(items);
          }
        }),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  const goTo = useCallback(
    async (placeId: string, from?: string | null) => {
      const start = from ?? locationNode;
      if (!start) {
        setMessage("Спершу позначте, де ви — натисніть на карту");
        return;
      }
      // Місця зі старого кураторського графа (кав'ярні, стійки) можуть не мати
      // відповідника в OSM-пакеті — тоді маршрут неможливий і це чесніше сказати.
      const known =
        places.length === 0 ||
        places.some((place) => place.id === placeId) ||
        /^gate_?[a-z]?\d+$/i.test(placeId);
      if (!known) {
        setRoute(null);
        setMessage("Цього місця немає в карті аеропорту");
        return;
      }
      try {
        const result = await getAirportRoute(start, placeId, needsWheelchair, AIRPORT);
        setRoute(result);
        setMessage(null);
      } catch {
        setMessage("Маршрут недоступний — можливо, потрібен ліфт");
      }
    },
    [locationNode, needsWheelchair, places],
  );

  // Маршрут до місця, з якого прийшли на екран.
  useEffect(() => {
    if (params.routeTo) {
      setTarget(params.routeTo);
      void goTo(params.routeTo);
    }
  }, [params.routeTo, goTo]);

  // «Я тут» — ручний тап по карті: GPS у приміщенні не працює.
  const handleTapMap = useCallback(
    async (pos: MapPosition & { floor: number }) => {
      try {
        const node = await getNearestNode(pos.lat, pos.lon, pos.floor, AIRPORT);
        setLocationNode(node.node_id);
        setCurrent({ lat: node.lat, lon: node.lon });
        if (target) {
          void goTo(target, node.node_id);
        }
      } catch {
        setCurrent({ lat: pos.lat, lon: pos.lon });
      }
    },
    [goTo, setLocationNode, target],
  );

  const handleSelectPlace = useCallback(
    (place: Place) => {
      setTarget(place.id);
      void goTo(place.id);
    },
    [goTo],
  );

  const highlighted = requestedIds.length > 0 ? requestedIds : target ? [target] : [];
  const requestedPlaces = places.filter((place) => requestedIds.includes(place.id));

  return (
    <View className="flex-1 bg-surface" style={{ paddingTop: topPadding }}>
      <View className="flex-row items-center justify-between px-5">
        <Text className="text-4xl font-bold text-ink">Map</Text>
        <Pressable
          onPress={() => setIs3D((value) => !value)}
          className="flex-row items-center gap-1 rounded-full bg-bg px-3 py-2"
        >
          <Icon name="map" color="primary" size={16} />
          <Text className="text-sm font-semibold text-primary">{is3D ? "3D" : "2D"}</Text>
        </Pressable>
      </View>

      <View className="mx-5 mb-3 mt-3 flex-1 overflow-hidden rounded-card border border-border bg-bg">
        <AirportMap
          airport={AIRPORT}
          places={places}
          route={route}
          current={current}
          highlightIds={highlighted}
          focusPlaceId={target ?? undefined}
          is3D={is3D}
          onSelectPlace={handleSelectPlace}
          onTapMap={handleTapMap}
          onError={() => setMessage("Карта недоступна — перевірте з'єднання")}
        />
      </View>

      {route ? (
        <View className="mx-5 mb-3 rounded-card bg-bg p-4">
          <View className="flex-row items-center gap-2">
            <Icon name="pin" color="primary" size={18} />
            <Text className="flex-1 text-lg font-semibold text-ink">
              {Math.round(route.distance_m)} м · {Math.round(route.minutes)} хв
            </Text>
            <Pressable
              onPress={() => {
                setRoute(null);
                setTarget(null);
              }}
            >
              <Icon name="close" color="muted" size={18} />
            </Pressable>
          </View>
          <ScrollView className="mt-2 max-h-24">
            {route.steps.map((step, index) => (
              <Text key={`${index}-${step}`} className="text-base text-muted">
                • {step}
              </Text>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {message && !route ? (
        <Text className="mx-5 mb-3 text-center text-base text-muted">{message}</Text>
      ) : null}

      {requestedPlaces.length > 0 ? (
        <View className="mx-5 mb-28 rounded-card bg-bg p-4">
          <Text className="text-sm font-semibold uppercase tracking-wider text-muted">
            {params.routeTo ? "Route to" : "Places"}
          </Text>
          {requestedPlaces.map((place) => (
            <Pressable key={place.id} onPress={() => handleSelectPlace(place)}>
              <Text className="text-lg font-semibold text-ink">{place.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View className="mb-28" />
      )}
    </View>
  );
}

import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getAirportPlaces, getAirportRoute, getNearestNode, getPlaces, getRoute } from "@/api";
import { AirportMap } from "@/components/AirportMap";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { findMapPlace, gateCode, type MapPoint } from "@/mapBridge";
import { useStore } from "@/store";
import type { MapNode, Place, Route } from "@/types";

const DEFAULT_START_NODE = "skycourt";

interface RouteInfo {
  route: Route;
  onMap: boolean;
}

function splitIds(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value.split(",").filter((id) => id !== "");
}

function targetName(target: string, mapPlaces: Place[], legacyPlaces: Place[]): string {
  const legacy = legacyPlaces.find((place) => place.id === target);
  if (legacy) {
    return legacy.name;
  }
  const code = gateCode(target);
  if (code) {
    return `Gate ${code}`;
  }
  const onMap = findMapPlace(mapPlaces, target);
  return onMap ? onMap.name : target;
}

interface RoutePanelProps {
  name: string;
  info: RouteInfo;
  onClose: () => void;
}

function RoutePanel({ name, info, onClose }: RoutePanelProps) {
  const { route, onMap } = info;
  return (
    <Card className="gap-2">
      <View className="flex-row items-center gap-2">
        <Icon name="navigate" color="blue" size={18} />
        <View className="flex-1">
          <MonoLabel>Route to</MonoLabel>
          <Text className="font-inter-bold text-[17px] text-ink">{name}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={12}>
          <Icon name="close" color="muted" size={18} />
        </Pressable>
      </View>
      <Text className="font-inter-semibold text-[15px] text-blue">
        {Math.max(1, Math.round(route.minutes))} min · {Math.round(route.distance_m)} m
      </Text>
      <ScrollView className="max-h-28">
        {route.steps.map((step, index) => (
          <Text key={`${index}-${step}`} className="font-inter text-[14px] text-text2">
            {index + 1}. {step}
          </Text>
        ))}
      </ScrollView>
      {onMap ? null : (
        <Text className="font-inter text-[12.5px] text-muted">This place is not on the map yet. Follow the signs.</Text>
      )}
    </Card>
  );
}

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ places?: string; routeTo?: string }>();
  const needs = useStore((state) => state.needs);
  const locationNode = useStore((state) => state.locationNode);
  const accessible = needs.includes("wheelchair");

  const [mapPlaces, setMapPlaces] = useState<Place[]>([]);
  const [legacyPlaces, setLegacyPlaces] = useState<Place[]>([]);
  const [target, setTarget] = useState<string | null>(null);
  const [position, setPosition] = useState<MapNode | null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const requestedIds = splitIds(params.places);
  const requestedPlaces = legacyPlaces.filter((place) => requestedIds.includes(place.id));

  useEffect(() => {
    getAirportPlaces()
      .then(setMapPlaces)
      .catch(() => setMapPlaces([]));
    getPlaces()
      .then(setLegacyPlaces)
      .catch(() => setLegacyPlaces([]));
  }, []);

  useEffect(() => {
    if (params.routeTo) {
      setTarget(params.routeTo);
    }
  }, [params.routeTo]);

  useEffect(() => {
    if (!target) {
      setRouteInfo(null);
      setMessage(null);
      return;
    }
    const mapTarget = findMapPlace(mapPlaces, target);
    if (mapTarget) {
      if (!position) {
        setRouteInfo(null);
        setMessage("Tap the map where you are to draw the route.");
        return;
      }
      getAirportRoute(position.node_id, mapTarget.id, accessible)
        .then((route) => {
          setRouteInfo({ route, onMap: true });
          setMessage(null);
        })
        .catch(() => {
          setRouteInfo(null);
          setMessage(accessible ? "No step-free route found." : "No route found.");
        });
      return;
    }
    getRoute(locationNode ?? DEFAULT_START_NODE, target, accessible)
      .then((route) => {
        setRouteInfo({ route, onMap: false });
        setMessage(null);
      })
      .catch(() => {
        setRouteInfo(null);
        setMessage("This place is not on the map yet. Follow the signs.");
      });
  }, [target, position, accessible, mapPlaces, locationNode]);

  function handleTapMap(point: MapPoint) {
    getNearestNode(point.lat, point.lon, point.floor)
      .then(setPosition)
      .catch(() => setMessage("Could not find that spot on the map."));
  }

  function closeRoute() {
    setTarget(null);
  }

  const focusPlace = target ? findMapPlace(mapPlaces, target) : null;
  const highlightIds = focusPlace ? [focusPlace.id] : [];
  const mapRoute = routeInfo && routeInfo.onMap ? routeInfo.route : null;
  const current: MapPoint | null = position ? { lat: position.lat, lon: position.lon, floor: position.floor } : null;

  return (
    <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 16 }}>
      <View className="flex-row items-end justify-between">
        <Text className="font-inter-extrabold text-[26px] tracking-[-0.6px] text-ink">Map</Text>
        <MonoLabel className="mb-1">{position ? "You are here · set" : "Tap the map: I'm here"}</MonoLabel>
      </View>

      <View className="mt-4 flex-1 overflow-hidden rounded-card border border-line bg-card">
        <AirportMap
          places={mapPlaces}
          route={mapRoute}
          current={current}
          highlightIds={highlightIds}
          focusPlace={focusPlace}
          onSelectPlace={setTarget}
          onTapMap={handleTapMap}
          onError={() => setMessage("Map is not available right now.")}
        />
      </View>

      <View className="mb-4 mt-3 gap-3">
        {routeInfo && target ? (
          <RoutePanel name={targetName(target, mapPlaces, legacyPlaces)} info={routeInfo} onClose={closeRoute} />
        ) : null}

        {message ? <Text className="text-center font-inter text-[14px] text-muted">{message}</Text> : null}

        {requestedPlaces.length > 0 && !routeInfo ? (
          <Card className="gap-2">
            <MonoLabel>Places</MonoLabel>
            {requestedPlaces.map((place) => (
              <Pressable key={place.id} onPress={() => setTarget(place.id)} className="flex-row items-center justify-between">
                <Text className="font-inter-semibold text-[16px] text-ink">{place.name}</Text>
                <Icon name="chevronRight" color="muted" size={16} />
              </Pressable>
            ))}
          </Card>
        ) : null}
      </View>
    </View>
  );
}

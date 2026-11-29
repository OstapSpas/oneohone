import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  getAirportPlaces,
  getAirportRoute,
  getExitRoute,
  getNearestNode,
  getPlaces,
  getRoute,
  isServerUnreachable,
  locateOnMap,
  navigateByPhoto,
  type UploadFile,
} from "@/api";
import colors from "@/colors";
import { AirportMap } from "@/components/AirportMap";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { CandidatesSheet, NearSheet, NoSignSheet, WhereAreYouSheet } from "@/components/LocateSheets";
import { MonoLabel } from "@/components/MonoLabel";
import { ServerError } from "@/components/ServerError";
import { SignCamera } from "@/components/SignCamera";
import { Toast } from "@/components/Toast";
import { findMapPlace, gateCode, type MapPoint } from "@/mapBridge";
import { isPositionFresh, minutesSince } from "@/position";
import { DEFAULT_AIRPORT, useStore } from "@/store";
import type { MapLocateResponse, MapSpot, NavDestination, NavPosition, Place, PositionSource, Route } from "@/types";

const DEFAULT_START_NODE = "skycourt";
const TOAST_MS = 2500;
const NOT_ON_MAP = "This place is not on the map yet. Follow the signs.";

type SheetKind = "none" | "where" | "near" | "candidates" | "noSign";

interface Target {
  name: string;
  mapRef: string | null;
  legacyId: string | null;
}

function splitIds(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value.split(",").filter((id) => id !== "");
}

function resolveTarget(destination: NavDestination, mapPlaces: Place[], legacyPlaces: Place[]): Target {
  if (destination.type === "exit") {
    return { name: "Nearest exit", mapRef: "exit", legacyId: null };
  }
  const id = destination.id ?? "";
  if (destination.type === "gate") {
    const code = gateCode(id) ?? id.toUpperCase();
    const gate = findMapPlace(mapPlaces, code);
    return { name: `Gate ${code}`, mapRef: gate ? gate.id : null, legacyId: `gate_${code.toLowerCase()}` };
  }
  const legacy = legacyPlaces.find((place) => place.id === id) ?? null;
  const linkedId = legacy?.map_place_id ?? id;
  const onMap = findMapPlace(mapPlaces, id) ?? findMapPlace(mapPlaces, linkedId);
  return {
    name: onMap?.name ?? legacy?.name ?? id,
    mapRef: onMap ? onMap.id : null,
    legacyId: legacy ? legacy.id : null,
  };
}

function spotToPosition(spot: MapSpot, source: PositionSource): NavPosition {
  return { nodeId: spot.node_id, lat: spot.lat, lon: spot.lon, floor: spot.floor, source, at: Date.now() };
}

interface RoutePanelProps {
  name: string;
  route: Route;
  onMap: boolean;
  onClose: () => void;
}

function RoutePanel({ name, route, onMap, onClose }: RoutePanelProps) {
  return (
    <Card className="gap-2">
      <View className="flex-row items-center gap-2">
        <Icon name="navigate" color="blue" size={18} />
        <View className="flex-1">
          <MonoLabel>Route to</MonoLabel>
          <Text className="font-inter-bold text-[17px] text-ink">{name}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close route">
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
      {onMap ? null : <Text className="font-inter text-[12.5px] text-muted">{NOT_ON_MAP}</Text>}
    </Card>
  );
}

interface NoMapCardProps {
  city: string;
  building: boolean;
}

function NoMapCard({ city, building }: NoMapCardProps) {
  const text = building
    ? "I'm building it from OpenStreetMap. Check back in a few minutes, or ask me the way."
    : "Ask me the way and I'll explain it step by step.";
  return (
    <View className="flex-1 items-center justify-center gap-3 px-6">
      <Icon name="map" color="muted" size={34} />
      <Text className="text-center font-inter-extrabold text-[22px] tracking-[-0.4px] text-ink">{`No map for ${city} yet`}</Text>
      <Text className="mb-2 text-center font-inter text-[15px] leading-[22px] text-text2">{text}</Text>
      <Button variant="blue" title="Ask the assistant" icon="chat" onPress={() => router.navigate("/assistant")} />
    </View>
  );
}

function ReadingOverlay() {
  return (
    <View className="absolute inset-0 items-center justify-center bg-ink/20">
      <View className="flex-row items-center gap-3 rounded-card bg-card px-5 py-4">
        <ActivityIndicator color={colors.blue} />
        <Text className="font-inter-semibold text-[15px] text-ink">Reading the sign…</Text>
      </View>
    </View>
  );
}

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ places?: string }>();
  const needs = useStore((state) => state.needs);
  const locationNode = useStore((state) => state.locationNode);
  const navigation = useStore((state) => state.navigation);
  const setDestination = useStore((state) => state.setDestination);
  const setNavPosition = useStore((state) => state.setNavPosition);
  const setNavRoute = useStore((state) => state.setNavRoute);
  const detectedAirport = useStore((state) => state.airport);
  const accessible = needs.includes("wheelchair");
  const { airport, destination, position, route } = navigation;

  const [mapPlaces, setMapPlaces] = useState<Place[]>([]);
  const [legacyPlaces, setLegacyPlaces] = useState<Place[]>([]);
  const [placesLoaded, setPlacesLoaded] = useState(false);
  const [serverDown, setServerDown] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [offMapRoute, setOffMapRoute] = useState<Route | null>(null);
  const [sheet, setSheet] = useState<SheetKind>("none");
  const [locateResult, setLocateResult] = useState<MapLocateResponse | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const mapTapRequest = useRef(0);
  const cameraFocusPosition = useRef<NavPosition | null>(null);
  const consumeCameraFocus = useCallback(() => {
    if (!position || cameraFocusPosition.current !== position) return false;
    cameraFocusPosition.current = null;
    return true;
  }, [position]);
  const clearedForDestination = useRef<NavDestination | null>(null);

  const target = destination && placesLoaded ? resolveTarget(destination, mapPlaces, legacyPlaces) : null;
  const mapRef = target ? target.mapRef : null;
  const legacyId = target && airport === DEFAULT_AIRPORT ? target.legacyId : null;
  const origin = route?.origin;
  const routeMatchesPosition = !!origin && !!position
    && origin.lat === position.lat && origin.lon === position.lon && origin.floor === position.floor
    && route?.accessible === accessible;

  useEffect(() => {
    setPlacesLoaded(false);
    const legacyRequest = airport === DEFAULT_AIRPORT ? getPlaces() : Promise.resolve([]);
    let unreachable = false;
    function emptyOnError(error: unknown): Place[] {
      if (isServerUnreachable(error)) {
        unreachable = true;
      }
      return [];
    }
    Promise.all([getAirportPlaces(airport).catch(emptyOnError), legacyRequest.catch(emptyOnError)]).then(([onMap, legacy]) => {
      setMapPlaces(onMap);
      setLegacyPlaces(legacy);
      setServerDown(unreachable);
      setPlacesLoaded(true);
    });
  }, [airport, reloadCount]);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    setOffMapRoute(null);
    if (!destination || !placesLoaded) {
      setMessage(null);
      return;
    }
    if (!position && clearedForDestination.current === destination) return;
    if (position) clearedForDestination.current = null;
    let cancelled = false;
    const stillCurrent = () => {
      const latest = useStore.getState().navigation;
      return !cancelled && latest.position === position && latest.destination === destination;
    };
    if (mapRef) {
      if (!position || !isPositionFresh(position)) {
        setMessage(null);
        setSheet("where");
        return;
      }
      if (routeMatchesPosition && position.source !== "tap") {
        return;
      }
      const request = mapRef === "exit"
        ? getExitRoute(position.nodeId, accessible, airport, position)
        : getAirportRoute(position.nodeId, mapRef, accessible, airport, position);
      request
        .then((mapRoute) => {
          if (!stillCurrent()) return;
          setNavRoute(mapRoute);
          setMessage(null);
        })
        .catch(() => {
          if (!stillCurrent()) return;
          setNavRoute(null);
          setMessage(accessible ? "No step-free route found." : "No route found.");
        });
      return () => { cancelled = true; };
    }
    if (legacyId) {
      getRoute(locationNode ?? DEFAULT_START_NODE, legacyId, accessible)
        .then((legacyRoute) => {
          if (!stillCurrent()) return;
          setOffMapRoute(legacyRoute);
          setMessage(null);
        })
        .catch(() => {
          if (stillCurrent()) setMessage(NOT_ON_MAP);
        });
      return () => { cancelled = true; };
    }
    setMessage(NOT_ON_MAP);
  }, [destination, placesLoaded, mapRef, legacyId, position, accessible, airport]);

  function acceptSpot(spot: MapSpot, source: PositionSource, spotRoute: Route | null) {
    mapTapRequest.current += 1;
    const localized = spotToPosition(spot, source);
    cameraFocusPosition.current = localized;
    setNavPosition(localized);
    setNavRoute(spotRoute);
    setLocateResult(null);
    setSheet("none");
    setMessage(null);
  }

  function showLocateResult(result: MapLocateResponse) {
    setLocateResult(result);
    if (result.position && result.confidence === "high") {
      acceptSpot(result.position, "photo", result.route ?? null);
      setToast(`You're at ${result.position.name}`);
      return;
    }
    if (result.position) {
      setSheet("near");
      return;
    }
    if (result.candidates.length > 0) {
      setSheet("candidates");
      return;
    }
    setSheet("noSign");
  }

  async function handlePhoto(photo: UploadFile) {
    setCameraOpen(false);
    setReading(true);
    setMessage(null);
    const near = position ? position.nodeId : null;
    try {
      const result = mapRef
        ? await navigateByPhoto(photo, mapRef, near, accessible, airport)
        : await locateOnMap(photo, near, airport);
      showLocateResult(result);
    } catch (error) {
      setMessage(isServerUnreachable(error) ? "Can't reach the server. Try the photo again." : "Couldn't check the photo. Try again.");
    } finally {
      setReading(false);
    }
  }

  function openCamera() {
    setSheet("none");
    setCameraOpen(true);
  }

  function startTapMode() {
    setSheet("none");
    setMessage("Tap the map where you are.");
  }

  function reuseLastPosition() {
    if (position) {
      setNavPosition({ ...position, at: Date.now() });
    }
    setSheet("none");
  }

  function handleTapMap(point: MapPoint) {
    const request = ++mapTapRequest.current;
    const isLatest = () => request === mapTapRequest.current && useStore.getState().navigation.airport === airport;
    getNearestNode(point.lat, point.lon, point.floor, airport)
      .then((node) => {
        if (!isLatest()) return;
        setNavPosition({ ...point, nodeId: node.node_id, source: "tap", at: Date.now() });
        setSheet("none");
        setMessage(null);
      })
      .catch(() => {
        if (isLatest()) setMessage("Could not find that spot on the map.");
      });
  }

  function handleSelectPlace(placeId: string) {
    if (sheet === "candidates" && locateResult) {
      const candidate = locateResult.candidates.find((spot) => spot.place_id === placeId);
      if (candidate) {
        acceptSpot(candidate, "candidate", null);
        return;
      }
    }
    setDestination({ type: "place", id: placeId });
  }

  function handleClearCurrent() {
    mapTapRequest.current += 1;
    clearedForDestination.current = destination;
    setNavPosition(null);
    setOffMapRoute(null);
    setSheet("none");
    setMessage(null);
  }

  function closeRoute() {
    setDestination(null);
    setOffMapRoute(null);
    setSheet("none");
  }

  function closeSheet() {
    setSheet("none");
    setLocateResult(null);
  }

  const candidates = sheet === "candidates" && locateResult ? locateResult.candidates : [];
  const candidateKey = candidates.map((spot) => spot.place_id ?? "").join(",");
  const focusPlace = mapRef && mapRef !== "exit" ? findMapPlace(mapPlaces, mapRef) : null;
  const focusId = focusPlace ? focusPlace.id : "";

  const highlightIds = useMemo(() => {
    if (candidateKey) {
      return splitIds(candidateKey);
    }
    return focusId ? [focusId] : [];
  }, [candidateKey, focusId]);

  const current = useMemo(() => {
    if (!position) {
      return null;
    }
    return { lat: position.lat, lon: position.lon, floor: position.floor, animate: position.source === "tap" };
  }, [position]);

  const mapRouteResult = destination && mapRef && position ? route : null;
  const mapRoute = mapRouteResult?.path.length ? mapRouteResult : null;
  const panelRoute = mapRoute ?? (destination ? offMapRoute : null);
  const requestedIds = splitIds(params.places);
  const requestedPlaces = [...legacyPlaces, ...mapPlaces].filter((place) => requestedIds.includes(place.id));
  const positionFresh = isPositionFresh(position);
  const statusText = positionFresh ? "You are here · set" : "Tap the map: I'm here";

  if (detectedAirport && !detectedAirport.hasMap) {
    return (
      <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-end justify-between">
          <Text className="font-inter-extrabold text-[26px] tracking-[-0.6px] text-ink">Map</Text>
          <MonoLabel className="mb-1">{detectedAirport.iata}</MonoLabel>
        </View>
        <View className="mb-4 mt-4 flex-1 rounded-card border border-line bg-card">
          <NoMapCard city={detectedAirport.city} building={detectedAirport.mapBuilding} />
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 16 }}>
      <View className="flex-row items-end justify-between">
        <Text className="font-inter-extrabold text-[26px] tracking-[-0.6px] text-ink">Map</Text>
        <MonoLabel className="mb-1">{`${airport} · ${statusText}`}</MonoLabel>
      </View>

      <View className="mt-4 flex-1 overflow-hidden rounded-card border border-line bg-card">
        <AirportMap
          key={airport}
          airport={airport}
          places={mapPlaces}
          route={mapRouteResult}
          current={current}
          consumeCameraFocus={consumeCameraFocus}
          highlightIds={highlightIds}
          focusPlace={focusPlace}
          onSelectPlace={handleSelectPlace}
          onTapMap={handleTapMap}
          onClearCurrent={handleClearCurrent}
          onError={() => setMessage("Map is not available right now.")}
        />
        <Toast text={toast} />
        {reading ? <ReadingOverlay /> : null}
      </View>

      <View className="mb-4 mt-3 gap-3">
        {panelRoute && target ? <RoutePanel name={target.name} route={panelRoute} onMap={mapRoute !== null} onClose={closeRoute} /> : null}

        {mapRoute
          ? <Button variant="blue" title="I'm lost — update" icon="camera" width="full" height={52} onPress={openCamera} />
          : <Button variant="white" title="Locate with camera" icon="camera" width="full" height={44} onPress={openCamera} />}

        {serverDown ? <ServerError onRetry={() => setReloadCount(reloadCount + 1)} /> : null}

        {message ? <Text className="text-center font-inter text-[14px] text-muted">{message}</Text> : null}

        {requestedPlaces.length > 0 && !destination ? (
          <Card className="gap-2">
            <MonoLabel>Places</MonoLabel>
            {requestedPlaces.map((place) => (
              <Pressable
                key={place.id}
                onPress={() => setDestination({ type: "place", id: place.id })}
                className="flex-row items-center justify-between"
              >
                <Text className="font-inter-semibold text-[16px] text-ink">{place.name}</Text>
                <Icon name="chevronRight" color="muted" size={16} />
              </Pressable>
            ))}
          </Card>
        ) : null}
      </View>

      {sheet === "where" ? (
        <WhereAreYouSheet
          lastMinutesAgo={position ? minutesSince(position.at) : null}
          onPhoto={openCamera}
          onTapMap={startTapMode}
          onUseLast={reuseLastPosition}
          onClose={closeSheet}
        />
      ) : null}
      {sheet === "near" && locateResult && locateResult.position ? (
        <NearSheet
          name={locateResult.position.name}
          onYes={() => {
            if (locateResult.position) {
              acceptSpot(locateResult.position, "photo", locateResult.route ?? null);
            }
          }}
          onRetake={openCamera}
          onPickOnMap={startTapMode}
          onClose={closeSheet}
        />
      ) : null}
      {sheet === "candidates" ? (
        <CandidatesSheet candidates={candidates} onPick={(spot) => acceptSpot(spot, "candidate", null)} onClose={closeSheet} />
      ) : null}
      {sheet === "noSign" && locateResult ? (
        <NoSignSheet readText={locateResult.read_text} onRetake={openCamera} onTapMap={startTapMode} onClose={closeSheet} />
      ) : null}

      <SignCamera visible={cameraOpen} onPhoto={handlePhoto} onClose={() => setCameraOpen(false)} />
    </View>
  );
}

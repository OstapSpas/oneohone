import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  getAirportPlaces,
  getAirportRoute,
  getExitRoute,
  getNearestNode,
  getPlaces,
  isServerUnreachable,
  locateOnMap,
  type UploadFile,
} from "@/api";
import colors from "@/colors";
import { AirportMap } from "@/components/AirportMap";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { CandidatesSheet, NearSheet, NoSignSheet, WhereAreYouSheet } from "@/components/LocateSheets";
import { PlaceCard } from "@/components/PlaceCard";
import { MonoLabel } from "@/components/MonoLabel";
import { ServerError } from "@/components/ServerError";
import { SignCamera } from "@/components/SignCamera";
import { Toast } from "@/components/Toast";
import { findMapPlace, gateCode, type MapPoint } from "@/mapBridge";
import { isNavigablePlace, isUsableMapRoute, placeKind, resolveMapPlace, toPlaceItem } from "@/places";
import { isPositionFresh, minutesSince } from "@/position";
import { DEFAULT_AIRPORT, useStore } from "@/store";
import type { MapLocateResponse, MapSpot, NavDestination, NavPosition, Place, PlaceCategory, PositionSource, Route, RouteLocation } from "@/types";
import { useT, type TFunction } from "@/i18n/useT";

const TOAST_MS = 2500;

type SheetKind = "none" | "where" | "near" | "candidates" | "noSign";

interface Target {
  name: string;
  mapRef: string | null;
  place: (Place & RouteLocation) | null;
  category: PlaceCategory | null;
}

function splitIds(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value.split(",").filter((id) => id !== "");
}

function resolveTarget(destination: NavDestination, mapPlaces: Place[], legacyPlaces: Place[], t: TFunction): Target {
  if (destination.type === "exit") {
    return { name: t("nearestExitName"), mapRef: "exit", place: null, category: null };
  }
  const id = destination.id ?? "";
  if (destination.type === "gate") {
    const code = gateCode(id) ?? id.toUpperCase();
    const gate = resolveMapPlace(mapPlaces, code);
    return { name: t("gateValue", { gate: code }), mapRef: gate?.id ?? null, place: gate, category: "gate" };
  }
  const legacy = findMapPlace(legacyPlaces, id) ?? legacyPlaces.find((place) => place.name === id);
  const place = resolveMapPlace(mapPlaces, id, legacy);
  return {
    name: place?.name ?? legacy?.name ?? findMapPlace(mapPlaces, id)?.name ?? id,
    mapRef: place?.id ?? null,
    place,
    category: place?.category ?? legacy?.category ?? findMapPlace(mapPlaces, id)?.category ?? null,
  };
}

interface Alternative {
  place: Place;
  walkMinutes: number;
}

function distinctAlternatives(places: Alternative[]): Alternative[] {
  const names = new Set<string>();
  return places.filter(({ place }) => {
    const name = place.name.trim().toLowerCase();
    if (names.has(name)) return false;
    names.add(name);
    return true;
  }).slice(0, 3);
}

function spotToPosition(spot: MapSpot, source: PositionSource): NavPosition {
  return { nodeId: spot.node_id, lat: spot.lat, lon: spot.lon, floor: spot.floor, source, at: Date.now() };
}

interface RoutePanelProps {
  name: string;
  route: Route;
  onClose: () => void;
}

function RoutePanel({ name, route, onClose }: RoutePanelProps) {
  const t = useT();
  const steps = route.distance_m === 0
    ? route.steps
    : route.steps.filter((step) => step !== "You have arrived" && step !== "You are already there");
  return (
    <Card className="gap-2">
      <View className="flex-row items-center gap-2">
        <Icon name="navigate" color="blue" size={18} />
        <View className="flex-1">
          <MonoLabel>{t("routeTo")}</MonoLabel>
          <Text className="font-inter-bold text-[17px] text-ink">{name}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={t("closeRoute")}>
          <Icon name="close" color="muted" size={18} />
        </Pressable>
      </View>
      <Text className="font-inter-semibold text-[15px] text-blue">
        {t("minutesMeters", { minutes: route.distance_m === 0 ? 0 : Math.max(1, Math.round(route.minutes)), meters: route.distance_m === 0 ? 0 : Math.max(1, Math.round(route.distance_m)) })}
      </Text>
      <ScrollView className="max-h-28">
        {steps.map((step, index) => (
          <Text key={`${index}-${step}`} className="font-inter text-[14px] text-text2">
            {index + 1}. {step}
          </Text>
        ))}
      </ScrollView>
    </Card>
  );
}

interface NoMapCardProps {
  city: string;
  building: boolean;
}

function NoMapCard({ city, building }: NoMapCardProps) {
  const t = useT();
  const text = building
    ? t("mapBuilding")
    : t("askTheWay");
  return (
    <View className="flex-1 items-center justify-center gap-3 px-6">
      <Icon name="map" color="muted" size={34} />
      <Text className="text-center font-inter-extrabold text-[22px] tracking-[-0.4px] text-ink">{t("noMapForCity", { city })}</Text>
      <Text className="mb-2 text-center font-inter text-[15px] leading-[22px] text-text2">{text}</Text>
      <Button variant="blue" title={t("askAssistant")} icon="chat" onPress={() => router.navigate("/assistant")} />
    </View>
  );
}

function ReadingOverlay() {
  const t = useT();
  return (
    <View className="absolute inset-0 items-center justify-center bg-ink/20">
      <View className="flex-row items-center gap-3 rounded-card bg-card px-5 py-4">
        <ActivityIndicator color={colors.blue} />
        <Text className="font-inter-semibold text-[15px] text-ink">{t("readingSign")}</Text>
      </View>
    </View>
  );
}

export default function MapScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ places?: string }>();
  const needs = useStore((state) => state.needs);
  const navigation = useStore((state) => state.navigation);
  const setDestination = useStore((state) => state.setDestination);
  const setNavPosition = useStore((state) => state.setNavPosition);
  const setNavRoute = useStore((state) => state.setNavRoute);
  const detectedAirport = useStore((state) => state.airport);
  const exploreAirport = useStore((state) => state.exploreAirport);
  const accessible = needs.includes("wheelchair");
  const { airport, destination, position, route } = navigation;

  const [mapPlaces, setMapPlaces] = useState<Place[]>([]);
  const [legacyPlaces, setLegacyPlaces] = useState<Place[]>([]);
  const [placesLoaded, setPlacesLoaded] = useState(false);
  const [serverDown, setServerDown] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [alternatives, setAlternatives] = useState<Alternative[]>([]);
  const [carouselWidth, setCarouselWidth] = useState(0);
  const carousel = useRef<ComponentRef<typeof ScrollView>>(null);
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

  const target = destination && placesLoaded ? resolveTarget(destination, mapPlaces, legacyPlaces, t) : null;
  const mapRef = target ? target.mapRef : null;
  const targetPlace = target?.place ?? null;
  const unavailableCategory = target && !mapRef ? target.category : null;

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
    if (!destination || !placesLoaded || !mapRef) {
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
    if (!position || !isPositionFresh(position)) {
      setMessage(null);
      setSheet("where");
      return;
    }
    const request = mapRef === "exit"
      ? getExitRoute(position.nodeId, accessible, airport, position)
      : getAirportRoute(position.nodeId, mapRef, accessible, airport, position);
    request
      .then((mapRoute) => {
        if (!stillCurrent()) return;
        if (isUsableMapRoute(mapRoute, position, targetPlace)) {
          setNavRoute(mapRoute);
          setMessage(null);
        } else {
          setNavRoute(null);
          setMessage(t("placeNavigationUnavailable"));
        }
      })
      .catch(() => {
        if (!stillCurrent()) return;
        setNavRoute(null);
        setMessage(accessible ? t("noStepFreeRoute") : t("noRoute"));
      });
    return () => { cancelled = true; };
  }, [destination, placesLoaded, mapRef, targetPlace, position, accessible, airport]);

  const showAlternatives = Boolean(target && !mapRef && !serverDown && alternatives.length);
  useEffect(() => {
    if (Platform.OS !== "web" || !showAlternatives) return;
    const node = carousel.current?.getScrollableNode() as unknown as HTMLElement | undefined;
    if (!node) return;

    let drag: { id: number; x: number; scroll: number } | null = null;
    let moved = false;
    const start = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      moved = false;
      if (event.pointerType !== "mouse") return;
      if (node.scrollWidth > node.clientWidth) {
        drag = { id: event.pointerId, x: event.clientX, scroll: node.scrollLeft };
      }
    };
    const move = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const delta = event.clientX - drag.x;
      if (!moved && Math.abs(delta) < 6) return;
      if (!moved) node.setPointerCapture(event.pointerId);
      moved = true;
      node.scrollLeft = drag.scroll - delta;
      event.preventDefault();
    };
    const end = (event: PointerEvent) => {
      if (event.pointerId === drag?.id) drag = null;
    };
    const click = (event: MouseEvent) => {
      if (!moved || event.detail === 0) return;
      event.stopPropagation();
      event.preventDefault();
    };
    const preventNativeDrag = (event: DragEvent) => event.preventDefault();

    node.addEventListener("pointerdown", start);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    node.addEventListener("click", click, true);
    node.addEventListener("dragstart", preventNativeDrag);
    return () => {
      node.removeEventListener("pointerdown", start);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      node.removeEventListener("click", click, true);
      node.removeEventListener("dragstart", preventNativeDrag);
    };
  }, [showAlternatives]);

  useEffect(() => {
    setAlternatives([]);
    if (!unavailableCategory || serverDown) return;
    const candidates = mapPlaces.filter(isNavigablePlace).filter((place) =>
      place.category === unavailableCategory && (!accessible || place.accessible !== false));
    if (!position || !isPositionFresh(position)) {
      setAlternatives(distinctAlternatives(candidates.map((place) => ({ place, walkMinutes: 0 }))));
      return;
    }
    let cancelled = false;
    Promise.all(candidates.map(async (place) => {
      const route = await getAirportRoute(position.nodeId, place.id, accessible, airport, position).catch(() => null);
      if (!route || !isUsableMapRoute(route, position, place)) return null;
      return {
        place,
        distance: route.distance_m,
        walkMinutes: route.distance_m > 0 ? Math.max(1, Math.round(route.minutes)) : 0,
      };
    })).then((routes) => {
      if (cancelled) return;
      const nearest = routes.flatMap((entry) => entry ? [entry] : [])
        .sort((a, b) => a.distance - b.distance);
      setAlternatives(distinctAlternatives(nearest));
    });
    return () => { cancelled = true; };
  }, [unavailableCategory, mapPlaces, position, accessible, airport, serverDown]);

  function acceptSpot(spot: MapSpot, source: PositionSource) {
    mapTapRequest.current += 1;
    const localized = spotToPosition(spot, source);
    cameraFocusPosition.current = localized;
    setNavPosition(localized);
    setLocateResult(null);
    setSheet("none");
    setMessage(null);
  }

  function showLocateResult(result: MapLocateResponse) {
    setLocateResult(result);
    if (result.position && result.confidence === "high") {
      acceptSpot(result.position, "photo");
      setToast(t("youAreAt", { airport: result.position.name }));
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
      const result = await locateOnMap(photo, near, airport);
      showLocateResult(result);
    } catch (error) {
      setMessage(isServerUnreachable(error) ? t("photoServerError") : t("photoCheckError"));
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
    setMessage(t("tapMapWhereYouAre"));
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
        if (isLatest()) setMessage(t("spotNotFound"));
      });
  }

  function handleSelectPlace(placeId: string) {
    if (sheet === "candidates" && locateResult) {
      const candidate = locateResult.candidates.find((spot) => spot.place_id === placeId);
      if (candidate) {
        acceptSpot(candidate, "candidate");
        return;
      }
    }
    setDestination({ type: "place", id: placeId });
  }

  function handleClearCurrent() {
    mapTapRequest.current += 1;
    clearedForDestination.current = destination;
    setNavPosition(null);
    setSheet("none");
    setMessage(null);
  }

  function closeRoute() {
    setDestination(null);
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

  const requestedKey = destination ? "" : params.places ?? "";
  const requestedMapKey = splitIds(requestedKey)
    .map((id) => findMapPlace(mapPlaces, id))
    .filter((place): place is Place => place !== null)
    .map((place) => place.id)
    .join(",");

  const highlightIds = useMemo(() => {
    if (candidateKey) {
      return splitIds(candidateKey);
    }
    if (focusId) {
      return [focusId];
    }
    return splitIds(requestedMapKey);
  }, [candidateKey, focusId, requestedMapKey]);

  const current = useMemo(() => {
    if (!position) {
      return null;
    }
    return { lat: position.lat, lon: position.lon, floor: position.floor, animate: position.source === "tap" };
  }, [position]);

  const mapRouteResult = destination && mapRef && position ? route : null;
  const mapRoute = mapRouteResult?.path.length ? mapRouteResult : null;
  const panelRoute = mapRoute && position && isUsableMapRoute(mapRoute, position, targetPlace) ? mapRoute : null;
  const requestedIds = splitIds(params.places);
  const requestedPlaces = [...legacyPlaces, ...mapPlaces].filter((place) => requestedIds.includes(place.id));
  const positionFresh = isPositionFresh(position);
  const statusText = positionFresh ? t("positionSet") : t("positionNotSet");

  if (detectedAirport && !detectedAirport.hasMap && !exploreAirport) {
    return (
      <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-end justify-between">
          <Text className="font-inter-extrabold text-[26px] tracking-[-0.6px] text-ink">{t("tabMap")}</Text>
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
        <Text className="font-inter-extrabold text-[26px] tracking-[-0.6px] text-ink">{t("tabMap")}</Text>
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
          onError={() => setMessage(t("mapNotAvailableNow"))}
        />
        <Toast text={toast} />
        {reading ? <ReadingOverlay /> : null}
      </View>

      <View className="mb-4 mt-3 gap-3">
        {panelRoute && target ? <RoutePanel name={target.name} route={panelRoute} onClose={closeRoute} /> : null}

        {target && !mapRef && !serverDown ? (
          <Card className="gap-2">
            <View className="flex-row items-center gap-2">
              <Text className="flex-1 font-inter-bold text-[17px] text-ink">{target.name}</Text>
              <Pressable onPress={closeRoute} accessibilityRole="button" accessibilityLabel={t("closeRoute")} hitSlop={12}>
                <Icon name="close" color="muted" size={18} />
              </Pressable>
            </View>
            <Text className="font-inter text-[14px] text-text2">{t("placeNavigationUnavailable")}</Text>
            {showAlternatives ? (
              <>
                <MonoLabel>{t("mappedAlternatives")}</MonoLabel>
                <ScrollView
                  ref={carousel}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  onLayout={(event) => setCarouselWidth(event.nativeEvent.layout.width)}
                  className="grow-0 select-none"
                  style={{ maxWidth: alternatives.length === 2 ? 280 : 396 }}
                  contentContainerClassName="gap-3 pb-1"
                >
                  {alternatives.map(({ place, walkMinutes }) => (
                    <PlaceCard
                      key={place.id}
                      place={toPlaceItem(place, placeKind(place.category), walkMinutes)}
                      placeFit={null}
                      compactWidth={Math.min(156, carouselWidth ? Math.floor(carouselWidth * 0.68) : 156)}
                      onPress={() => setDestination({ type: "place", id: place.id })}
                    />
                  ))}
                </ScrollView>
              </>
            ) : null}
          </Card>
        ) : null}

        {mapRoute
          ? <Button variant="blue" title={t("imLost")} icon="camera" width="full" height={52} onPress={openCamera} />
          : <Button variant="white" title={t("locateWithCamera")} icon="camera" width="full" height={44} onPress={() => setSheet("where")} />}

        {serverDown ? <ServerError onRetry={() => setReloadCount(reloadCount + 1)} /> : null}

        {message ? <Text className="text-center font-inter text-[14px] text-muted">{message}</Text> : null}

        {requestedPlaces.length > 0 && !destination ? (
          <Card className="gap-2">
            <MonoLabel>{t("places")}</MonoLabel>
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
              acceptSpot(locateResult.position, "photo");
            }
          }}
          onRetake={openCamera}
          onPickOnMap={startTapMode}
          onClose={closeSheet}
        />
      ) : null}
      {sheet === "candidates" ? (
        <CandidatesSheet candidates={candidates} onPick={(spot) => acceptSpot(spot, "candidate")} onClose={closeSheet} />
      ) : null}
      {sheet === "noSign" && locateResult ? (
        <NoSignSheet readText={locateResult.read_text} onRetake={openCamera} onTapMap={startTapMode} onClose={closeSheet} />
      ) : null}

      <SignCamera visible={cameraOpen} onPhoto={handlePhoto} onClose={() => setCameraOpen(false)} />
    </View>
  );
}

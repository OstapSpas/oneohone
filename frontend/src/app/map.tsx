/**
 * Map screen — Frontend 2. Chrome implements the approved frames exactly:
 * header (88 px, back + title + mono eyebrow), filter chips (graphite active),
 * long-press hint + "I'm lost" action, camera entry (44×44 viewfinder glyph)
 * stacked above the collapsible floor selector (51:27), place sheet (9:2),
 * static route card (3:15 / 23:4 with the designed Start walking button),
 * active-guidance chrome (23:5: instruction banner + progress card + End /
 * Recalibrate) and dark read-back toast. Leaflet renders only the plan,
 * markers and cords.
 *
 * Navigation flow: no default position and no simulated movement. The route
 * is computed only when both the user location (long-press / camera) and the
 * destination are known, and is recalculated whenever the location updates.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useCanGoBack, useRouter } from "expo-router";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { AirportMap } from "../features/map/AirportMap";
import { loadPlaces } from "../data/source";
import { useMapStore } from "../store/mapStore";
import { M_PER_PX } from "../config";
import type { PlaceCategory } from "../types";

const INK = "#23272B";
const INK2 = "#6E7276";
const INK3 = "#9A9DA1";
const HAIR = "#C7C5BF";
const ACCENT = "#1E56E8";
const ARCHIVO = "Archivo_400Regular";
const ARCHIVO_M = "Archivo_500Medium";
const ARCHIVO_SB = "Archivo_600SemiBold";
const ARCHIVO_B = "Archivo_700Bold";
const MONO = "FragmentMono_400Regular";

const FILTERS: { label: string; category: PlaceCategory | null }[] = [
  { label: "All", category: null },
  { label: "Food", category: "food" },
  { label: "Café", category: "cafe" },
  { label: "Toilets", category: "toilet" },
  { label: "Pharmacy", category: "pharmacy" },
  { label: "PRM", category: "prm_assist" },
  { label: "Gates", category: "gate" },
  { label: "Info", category: "info" },
  { label: "ATM", category: "atm" },
];

const CATEGORY_LABEL: Partial<Record<PlaceCategory, string>> = {
  gate: "Gate",
  cafe: "Café",
  food: "Food",
  toilet: "Toilets",
  pharmacy: "Pharmacy",
  info: "Info point",
  atm: "ATM",
  security: "Security",
  passport: "Passport control",
  luggage_storage: "Luggage storage",
  prm_assist: "PRM assistance",
  seating: "Seating",
  lounge: "Lounge",
  exit: "Exit",
  medical: "Medical",
  shop: "Shop",
};

const ZONE_LABEL: Record<string, string> = {
  landside: "Landside",
  airside_schengen: "Pier A · Schengen",
  airside_non_schengen: "Pier B · Non-Schengen",
};

/** Short zone suffix for the instruction banner line ("… · Pier A"). */
const ZONE_SHORT: Record<string, string> = {
  landside: "Landside",
  airside_schengen: "Pier A",
  airside_non_schengen: "Pier B",
};

/** "05:00–21:00" → open now (best-effort, quiet on parse fail). */
function openState(hours?: string): { open: boolean } | null {
  if (!hours) return null;
  const m = hours.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const [, sh, sm, eh, em] = m;
  const start = +sh * 60 + +sm;
  const end = +eh * 60 + +em;
  const now = new Date();
  const t = now.getHours() * 60 + now.getMinutes();
  const open = start <= end ? t >= start && t <= end : t >= start || t <= end;
  return { open };
}

/* --- designed glyphs ----------------------------------------------------- */

function LayersIcon({ size = 14 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 14 14" fill="none">
      <Path d="M7 1.2 12.8 4 7 6.8 1.2 4Z" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
      <Path d="M1.5 7.1 7 9.8l5.5-2.7" stroke={INK3} strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M1.5 10.1 7 12.8l5.5-2.7" stroke={INK3} strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ChevronUp({ size = 8, color = INK3 }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 8 8" fill="none">
      <Path d="M1 5.2 4 2.2l3 3" stroke={color} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Camera entry glyph — viewfinder corner brackets + blue center dot (60:70). */
function ViewfinderGlyph({ size = 18 }: { size?: number }) {
  const c = INK;
  const arm = 5;
  const w = 1.6;
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none">
      <Path d={`M1 ${1 + arm} V3 Q1 1 3 1 H${1 + arm}`} stroke={c} strokeWidth={w} strokeLinecap="round" />
      <Path d={`M${17 - arm} 1 H15 Q17 1 17 3 V${1 + arm}`} stroke={c} strokeWidth={w} strokeLinecap="round" />
      <Path d={`M17 ${17 - arm} V15 Q17 17 15 17 H${17 - arm}`} stroke={c} strokeWidth={w} strokeLinecap="round" />
      <Path d={`M1 ${17 - arm} V15 Q1 17 3 17 H${1 + arm}`} stroke={c} strokeWidth={w} strokeLinecap="round" />
      <Circle cx="9" cy="9" r="2.2" fill={ACCENT} />
    </Svg>
  );
}

function BackGlyph() {
  return (
    <Svg width={8} height={12} viewBox="0 0 8 12" fill="none">
      <Path d="M6.5 1 1.5 6l5 5" stroke={INK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Instruction-banner arrow (banner 25:175, 20 px box). */
function ArrowUpGlyph() {
  return (
    <Svg width={20} height={20} viewBox="0 0 20 20" fill="none">
      <Path
        d="M10 17V3M10 3 4.5 8.5M10 3l5.5 5.5"
        stroke="#FFFFFF"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Camera glyph for the LIVE chip (11 px) and Recalibrate (14 px). */
function CamGlyph({ size = 11, color = "#FFFFFF" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 14 14" fill="none">
      <Rect x="1" y="3" width="8.5" height="8" rx="1.6" stroke={color} strokeWidth="1.2" />
      <Path d="M9.5 6.2 13 4.2v5.6L9.5 7.8" stroke={color} strokeWidth="1.2" strokeLinejoin="round" />
    </Svg>
  );
}

/** Wheelchair glyph for the Avoid stairs pill (23:801, 14 px). */
function WheelchairGlyph() {
  return (
    <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
      <Circle cx="7.4" cy="2.4" r="1.5" fill={ACCENT} />
      <Path
        d="M7.2 4.6v3.6h3.2l1.6 3.2M7.2 5.8H9.6"
        stroke={ACCENT}
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M6.4 6.8a3.4 3.4 0 1 0 3.9 4.6"
        stroke={ACCENT}
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/* --- small building blocks ------------------------------------------------ */

function Tag({
  label,
  tone,
}: {
  label: string;
  tone: "accent" | "quiet" | "outline";
}) {
  const bg =
    tone === "accent" ? "#E7EDFC" : tone === "quiet" ? "#F1F0ED" : "#FFFFFF";
  const color = tone === "accent" ? ACCENT : tone === "quiet" ? INK2 : INK2;
  return (
    <View
      className="rounded-md"
      style={{
        backgroundColor: bg,
        // design tags: 16 px tall, ~7 px side padding (tag/open-now 58×16)
        paddingVertical: 3,
        paddingHorizontal: 7,
        borderWidth: tone === "outline" ? 1 : 0,
        borderColor: HAIR,
      }}
    >
      <Text
        style={{
          fontFamily: MONO,
          fontSize: 8,
          letterSpacing: 0.5,
          color,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/* --- floor selector (51:27) ----------------------------------------------- */

function FloorSelector() {
  const [open, setOpen] = useState(false);
  const { floor, setFloor } = useMapStore();
  if (!open) {
    return (
      <Pressable
        onPress={() => setOpen(true)}
        className="flex-row items-center justify-center gap-1.5 rounded-[10px] bg-white"
        style={{ width: 68, height: 44, borderWidth: 1, borderColor: HAIR, shadowColor: "#141517", shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 }}
      >
        <LayersIcon />
        <Text style={{ fontFamily: MONO, fontSize: 10, color: INK }}>L{floor}</Text>
        <ChevronUp />
      </Pressable>
    );
  }
  return (
    <View
      className="overflow-hidden rounded-xl bg-white"
      style={{ width: 68, borderWidth: 1, borderColor: HAIR, shadowColor: "#141517", shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 }}
    >
      {[2, 1, 0].map((f, i) => (
        <Pressable
          key={f}
          onPress={() => {
            setFloor(f);
            setOpen(false);
          }}
          className="items-center justify-center"
          style={{
            width: 62,
            height: 44,
            marginLeft: 2,
            marginTop: i === 0 ? 2 : 2,
            borderRadius: 10,
            marginBottom: i === 2 ? 2 : 0,
            backgroundColor: floor === f ? INK : "transparent",
          }}
        >
          <Text style={{ fontFamily: MONO, fontSize: 10, color: floor === f ? "#FFFFFF" : INK2 }}>
            L{f}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/* --- header ---------------------------------------------------------------- */

function Header({ onBack, manual = false }: { onBack: () => void; manual?: boolean }) {
  const floor = useMapStore((s) => s.floor);
  const title = floor === 0 ? "ARRIVALS" : "SKYCOURT";
  const eyebrow =
    floor === 0
      ? "GROUND LEVEL · L0"
      : floor === 2
        ? "MEZZANINE · LEVEL 2"
        : "DEPARTURES · LEVEL 1";
  return (
    <View
      className="absolute left-0 right-0 top-0 h-[88px] flex-row items-center px-4"
      style={{ backgroundColor: "rgba(255,255,255,0.9)", paddingTop: 22 }}
    >
      <Pressable
        onPress={onBack}
        className="h-8 w-8 items-center justify-center rounded-full bg-white"
        style={{ borderWidth: 1, borderColor: HAIR }}
      >
        <BackGlyph />
      </Pressable>
      <View className="ml-2.5">
        <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 13, letterSpacing: 0.3, color: INK }}>
          {manual ? "WHERE AM I?" : title}
        </Text>
        <Text style={{ fontFamily: MONO, fontSize: 8, letterSpacing: 0.8, color: INK3, marginTop: 2 }}>
          {manual ? "MANUAL SELECTION" : eyebrow}
        </Text>
      </View>
    </View>
  );
}

/* --- screen ----------------------------------------------------------------- */

export default function MapScreen() {
  const router = useRouter();
  // On web router.canGoBack() throws (Expo Router only supports the hook), so
  // read the flag through the hook instead of guarding the back call manually.
  const canGoBack = useCanGoBack();
  const {
    floor,
    places,
    route,
    transitionKinds,
    current,
    highlightIds,
    selectedPlaceId,
    navDestPlaceId,
    pendingDestPlaceId,
    navigating,
    avoidStairs,
    walkedIndex,
    manualMode,
    filterCategory,
    toast,
    setFloor,
    setPlaces,
    setFilter,
    setManualMode,
    setAvoidStairs,
    showToast,
    planRoute,
    startWalking,
    cancelPreview,
  } = useMapStore();

  useEffect(() => {
    loadPlaces().then(setPlaces);
  }, [setPlaces]);

  // toast auto-dismiss
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => showToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast, showToast]);

  const selectedPlace = useMemo(
    () => places.find((p) => p.id === selectedPlaceId) ?? null,
    [places, selectedPlaceId],
  );
  const navDest = useMemo(
    () => places.find((p) => p.id === navDestPlaceId) ?? null,
    [places, navDestPlaceId],
  );
  // destination parked while the user localizes (Route tapped with no
  // position yet) — preserved through manual selection or camera flow
  const pendingDest = useMemo(
    () => places.find((p) => p.id === pendingDestPlaceId) ?? null,
    [places, pendingDestPlaceId],
  );
  const previewDest = navDest ?? pendingDest;
  const showingPreview = previewDest !== null;

  // the route renders statically (no walking state) — the card zone switches
  // between the place sheet (3:14) and the route card (3:15 / 23:4); the
  // multi-floor variant drops the chips row and grows the card
  const multiFloorPreview =
    route !== null && new Set(route.path.map((p) => p.floor)).size > 1;
  const showAvoidStairs = route !== null &&
    (multiFloorPreview || route.steps.some((step) => /stairs|staircase/i.test(step)));
  const showFilters = !multiFloorPreview || !avoidStairs;
  const hasCard = showingPreview || selectedPlace !== null;
  const bottomInset = multiFloorPreview ? 14 : showingPreview ? 33 : hasCard ? 82 : 16;
  const [cardHeight, setCardHeight] = useState(0);
  const [manualPosition, setManualPosition] = useState<{ x: number; y: number; floor: number } | null>(null);
  useEffect(() => { if (!manualMode) setManualPosition(null); }, [manualMode]);
  const nearestPlace = manualPosition ? places.filter((p) => p.floor === manualPosition.floor).reduce<typeof places[number] | null>((best, p) => !best || Math.hypot(p.x - manualPosition.x, p.y - manualPosition.y) < Math.hypot(best.x - manualPosition.x, best.y - manualPosition.y) ? p : best, null) : null;

  // 23:5 active guidance — entered via the route card's "Start walking".
  // The route display stays static (walkedIndex stays 0, no simulated
  // movement); banner + progress card values derive from the real state.
  const activeNav = navigating && route !== null && navDest !== null;
  const nav = useMemo(() => {
    if (!route || !navDest) return null;
    const idx = Math.min(walkedIndex, route.path.length - 1);
    let totalPx = 0;
    let remPx = 0;
    for (let i = 0; i < route.path.length - 1; i++) {
      const seg = Math.hypot(
        route.path[i + 1].x - route.path[i].x,
        route.path[i + 1].y - route.path[i].y,
      );
      totalPx += seg;
      if (i >= idx) remPx += seg;
    }
    const frac = totalPx > 0 ? remPx / totalPx : 1;
    const pct = totalPx > 0 ? Math.round((1 - frac) * 100) : 0;
    const minutesLeft = Math.max(1, Math.round(route.minutes * frac));
    const arrive = new Date(Date.now() + minutesLeft * 60_000);
    const hh = String(arrive.getHours()).padStart(2, "0");
    const mm = String(arrive.getMinutes()).padStart(2, "0");
    return {
      remainingM: Math.max(0, Math.round(remPx * M_PER_PX)),
      pct,
      minutesLeft,
      arriveAt: `${hh}:${mm}`,
      nextStep: route.steps[0] ?? null,
      destName: navDest.name,
      zoneShort: ZONE_SHORT[navDest.zone] ?? null,
    };
  }, [route, navDest, walkedIndex]);

  const onSelectPlace = useCallback((placeId: string | null) => {
    // Read the latest selection from the store so this callback stays stable —
    // a new identity made the memoized map (and its bridge effect) re-render
    // on every selection change.
    const s = useMapStore.getState();
    if (s.navigating || s.manualMode) return;
    // Tapping a marker always leaves its card visible — re-tapping the same
    // marker must not clear the selection (it read as an unreliable click).
    // Tapping empty map posts null and dismisses the card + displayed route.
    if (placeId === null) {
      // dismiss the card, a displayed route and a pending route request
      if (s.route || s.pendingDestPlaceId) s.cancelPreview();
      s.selectPlace(null);
      return;
    }
    if (placeId === s.selectedPlaceId) return;
    if (s.route || s.pendingDestPlaceId) s.cancelPreview();
    s.selectPlace(placeId);
  }, []);

  const onLongPressMap = useCallback(
    (at: { x: number; y: number; floor: number }) => {
      const state = useMapStore.getState();
      if (!state.manualMode) {
        if (state.navigating) return;
        state.setManualMode(true);
      }
      setManualPosition(at);
    },
    [],
  );

  // place sheet distance line — removed in the approved compact card design

  const open = selectedPlace ? openState(selectedPlace.hours) : null;

  return (
    // overflow-hidden: the map is the only pan/zoom surface; the app screen
    // itself never scrolls (requirement: chrome stays fixed over the map)
    <View className="flex-1 bg-paper overflow-hidden">
      <AirportMap
        places={places}
        route={manualMode ? null : route}
        transitionKinds={transitionKinds}
        walkedIndex={0}
        current={manualMode ? manualPosition : current}
        currentNodeId={null}
        highlightIds={highlightIds}
        selectedPlaceId={selectedPlaceId}
        focusPlaceId={null}
        floor={floor}
        manualMode={manualMode}
        onSelectPlace={onSelectPlace}
        onLongPressMap={onLongPressMap}
        dimOthers={route !== null}
      />

      {/* header — browse/preview frames (3:15, 23:4); the active-guidance
          frame 23:5 replaces it with the instruction banner. Opening /map
          directly leaves no history entry; only pop when one exists, otherwise
          expo-router throws GO_BACK. `useCanGoBack` is the web-safe read. */}
      {(!navigating || manualMode) && <Header manual={manualMode} onBack={() => manualMode ? setManualMode(false) : canGoBack && router.back()} />}

      {/* manual-positioning prompt (23:8) */}
      {manualMode && (
        <View className="absolute left-0 right-0 items-center" style={{ top: 100, zIndex: 10 }} pointerEvents="box-none">
          <View
            className="flex-row items-center rounded-full bg-white px-4 py-2.5"
            style={{ borderWidth: 1, borderColor: HAIR, shadowColor: "#141517", shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}
          >
            <Text style={{ fontFamily: ARCHIVO_M, fontSize: 12, color: INK }}>
              Tap your location on the map
            </Text>
          </View>
        </View>
      )}

      {manualMode && <>
        <View className="absolute items-end" style={{ right: 16, bottom: 256 }}><FloorSelector /></View>
        <View className="absolute left-4 right-4 rounded-[16px] bg-white" style={{ bottom: 94, padding: 16, borderWidth: 1, borderColor: HAIR, shadowColor: "#24262B", shadowOpacity: 0.1, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}>
          <View className="flex-row items-center"><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ACCENT, marginRight: 8 }} /><Text style={{ fontFamily: ARCHIVO_SB, fontSize: 15, color: INK }}>{manualPosition ? "Pin placed" : "Select your position"}</Text></View>
          <Text style={{ fontFamily: ARCHIVO, fontSize: 12.5, color: INK2, marginTop: 10 }}>{manualPosition ? (nearestPlace ? `Near ${nearestPlace.name} · Level ${manualPosition.floor}` : `Level ${manualPosition.floor}`) : "Tap your location on the map"}</Text>
          <Text style={{ fontFamily: MONO, fontSize: 8, color: INK3, marginTop: 10 }}>YOU SET THIS POSITION · TAP TO MOVE</Text>
          <View className="flex-row" style={{ gap: 8, marginTop: 12 }}>
            <Pressable disabled={!manualPosition} onPress={() => { if (manualPosition) useMapStore.getState().updateLocation(manualPosition); }} className="items-center justify-center rounded-[10px]" style={{ height: 38, flex: 1, backgroundColor: manualPosition ? ACCENT : HAIR }}><Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: "white" }}>Set position here</Text></Pressable>
            <Pressable onPress={() => { setManualMode(false); router.push("/locate"); }} className="items-center justify-center rounded-[10px]" style={{ width: 70, height: 38, borderWidth: 1, borderColor: HAIR }}><Text style={{ fontFamily: ARCHIVO_M, fontSize: 12, color: INK }}>Camera</Text></Pressable>
          </View>
        </View>
      </>}

      {/* accessibility pill (23:4) — an all-lift multi-floor route is the
          "Avoid stairs · on" case; display matches the frame */}
      {route && !manualMode && !navigating && multiFloorPreview && avoidStairs && (
        <View
          className="absolute flex-row items-center rounded-[15px]"
          style={{ left: 16, top: 96, height: 30, backgroundColor: "#E7EDFC", paddingLeft: 10, paddingRight: 14 }}
          pointerEvents="none"
        >
          <WheelchairGlyph />
          <Text style={{ fontFamily: ARCHIVO_M, fontSize: 11, color: ACCENT, marginLeft: 6 }}>
            Avoid stairs · on
          </Text>
        </View>
      )}

      {/* bottom chrome — anchored to the viewport bottom (design: chips sit
          220 above the bottom edge in every card state: place card 82+114+24,
          route card 33+183+4), so it never moves with map gestures and
          holds its position on any screen height. The multi-floor route card
          (23:4) drops the chips and grows the card: 14+228. Hidden during
          active guidance (23:5), which renders its own chrome below. */}
      {!activeNav && !manualMode && (
      <View
        className="absolute left-0 right-0 bottom-0 px-5"
        pointerEvents="box-none"
        style={{ paddingBottom: bottomInset }}
      >
        {/* hint + I'm lost + chips — the frame shows the chip scroll row
            spanning the full width (PRM fully visible to x≈386) below the
            controls; "I'm lost" re-enters manual positioning, and the updated
            location recalculates a displayed route */}
          <View pointerEvents="box-none">
            <View className="flex-row items-center" style={{ paddingRight: 88 }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: MONO,
                fontSize: 7,
                letterSpacing: 0.8,
                color: INK3,
                marginBottom: 12,
                flex: 1,
              }}
            >
              USE CAMERA TO SET YOUR POSITION
            </Text>
            <Pressable
              onPress={() => router.push("/locate")}
              hitSlop={{ top: 2, bottom: 2 }}
              className="rounded-full"
              style={{
                paddingHorizontal: 12,
                height: 40,
                minWidth: 44,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 12,
                marginLeft: 8,
                backgroundColor: "#FFFFFF",
                borderWidth: 1,
                borderColor: HAIR,
              }}
            >
              <Text style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 0.8, color: INK }}>
                I'M LOST
              </Text>
            </Pressable>
          </View>
            {showFilters && <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginRight: -20 }}
              contentContainerStyle={{ gap: 8, paddingRight: 8, minHeight: 44, alignItems: "center" }}
            >
              {FILTERS.map((f) => {
                const active = filterCategory === f.category;
                return (
                  <Pressable
                    key={f.label}
                    onPress={() => setFilter(f.category)}
                    hitSlop={{ top: 4, bottom: 4 }}
                    className="rounded-full"
                    style={{
                      paddingHorizontal: 12,
                      height: 36,
                      minWidth: 44,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: active ? INK : "#FFFFFF",
                      borderWidth: 1,
                      borderColor: active ? INK : HAIR,
                    }}
                  >
                    <Text style={{ fontFamily: ARCHIVO_M, fontSize: 14, color: active ? "#FFFFFF" : INK }}>
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>}
          </View>

        {/* right controls: camera + floor selector, constant bottom offset —
            the design keeps selector bottom at 584 (260 above the viewport
            bottom) in every browse/preview state. Figma anchors both right
            edges at x = 374 on the 390 px frame, i.e. a 16 px viewport inset
            (camera 44×44, floor 56×36, 8 px apart). */}
        <View className="absolute items-end" style={{ right: 16, bottom: bottomInset + (hasCard ? cardHeight : 0) + (hasCard && showFilters ? (showingPreview ? 4 : 24) : 0) + (showFilters ? 56 : 12) }} pointerEvents="box-none">
          <Pressable
            onPress={() => router.push("/locate")}
            className="items-center justify-center rounded-xl bg-white"
            style={{ width: 52, height: 52, borderWidth: 1, borderColor: HAIR, shadowColor: "#141517", shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 }}
          >
            <ViewfinderGlyph />
          </Pressable>
          <View style={{ height: 8 }} />
          <FloorSelector />
        </View>

        {/* card slot — fixed design heights (place 114, route card 183/228)
            keep the chips row anchored at the same position in every state */}
        {hasCard && <View
          pointerEvents="box-none"
          onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}
          style={{
            marginTop: !showFilters ? 0 : showingPreview ? 4 : 24,
          }}
        >
            {showingPreview && previewDest ? (
              /* route preview card — single-floor per Map — Route 3:15
                 (r16 358×183: head +17, meta +43, steps +70, button +128),
                 multi-floor per Route — Accessible 23:4 (358×228: tag under
                 the name, accessibility note, taller button zone) */
              <View
                className="rounded-[16px] bg-white"
                style={{ marginHorizontal: -4, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 16, borderWidth: 1, borderColor: HAIR, shadowColor: "#141517", shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}
              >
                <View className="flex-row items-center justify-between">
                  <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 15, color: INK }}>
                    {previewDest.name}
                  </Text>
                  {!multiFloorPreview && avoidStairs && route && (
                    <View className="rounded-md" style={{ backgroundColor: "#E7EDFC", paddingVertical: 3, paddingHorizontal: 7 }}>
                      <Text style={{ fontFamily: MONO, fontSize: 8, letterSpacing: 0.5, color: ACCENT }}>STEP-FREE</Text>
                    </View>
                  )}
                  {!multiFloorPreview && !avoidStairs && transitionKinds.includes("lift") && (
                    <View className="rounded-md" style={{ backgroundColor: "#E7EDFC", paddingVertical: 3, paddingHorizontal: 7 }}>
                      <Text style={{ fontFamily: MONO, fontSize: 8, letterSpacing: 0.5, color: ACCENT }}>
                        VIA LIFT
                      </Text>
                    </View>
                  )}
                  {!multiFloorPreview && !avoidStairs && !transitionKinds.includes("lift") && transitionKinds.includes("escalator") && (
                    <View className="rounded-md" style={{ backgroundColor: "#E7EDFC", paddingVertical: 3, paddingHorizontal: 7 }}>
                      <Text style={{ fontFamily: MONO, fontSize: 8, letterSpacing: 0.5, color: ACCENT }}>
                        VIA ESCALATOR
                      </Text>
                    </View>
                  )}
                </View>
                {multiFloorPreview && (transitionKinds.includes("lift") || transitionKinds.includes("escalator")) && (
                  <View className="flex-row" style={{ marginTop: 8 }}>
                    <View className="self-start rounded-md" style={{ backgroundColor: "#E7EDFC", paddingVertical: 3, paddingHorizontal: 7 }}>
                      <Text style={{ fontFamily: MONO, fontSize: 8, letterSpacing: 0.5, color: ACCENT }}>
                        {transitionKinds.includes("lift") ? "VIA LIFT" : "VIA ESCALATOR"}
                      </Text>
                    </View>
                  </View>
                )}

                {/* meta row: blue time + distance + step-free (baseline-aligned) */}
                <View className="flex-row items-baseline" style={{ marginTop: multiFloorPreview ? 8 : 10, gap: 10 }}>
                  <Text style={{ fontFamily: ARCHIVO_B, fontSize: 16, color: ACCENT }}>
                    {route ? `${route.minutes} min` : current ? "Route unavailable" : "Set your location"}
                  </Text>
                  <Text style={{ fontFamily: ARCHIVO_M, fontSize: 11.5, color: INK }}>
                    {route ? `${route.distance_m} m` : ""}
                  </Text>
                  <Text style={{ fontFamily: ARCHIVO, fontSize: 11.5, color: INK2 }}>
                    {route ? (transitionKinds.includes("escalator") ? `${new Set(route.path.map((p) => p.floor)).size} levels` : "Step-free") : ""}
                  </Text>
                </View>

                {showAvoidStairs && <View className="flex-row items-center justify-between" style={{ marginTop: 8 }}>
                  <Text style={{ fontFamily: ARCHIVO_M, fontSize: 12, color: INK }}>Avoid stairs</Text>
                  <Pressable accessibilityRole="switch" accessibilityLabel="Avoid stairs" accessibilityState={{ checked: avoidStairs }} onPress={() => setAvoidStairs(!avoidStairs)} style={{ width: 36, height: 20, borderRadius: 10, backgroundColor: avoidStairs ? ACCENT : HAIR, justifyContent: "center", alignItems: avoidStairs ? "flex-end" : "flex-start", paddingHorizontal: 2 }}>
                    <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: "white" }} />
                  </Pressable>
                </View>}

                {/* route steps — bullets per the frames: blue = level change,
                    outline = walk, ink = arrival; content from the router */}
                {route && <View style={{ marginTop: 10 }}>
                  {(route?.steps ?? []).slice(0, 3).map((step, i) => {
                    const isTransition = /lift|escalator/i.test(step);
                    const isLast = !!route && i === Math.min(route.steps.length, 3) - 1 && i === route.steps.length - 1;
                    const dotColor = isTransition ? ACCENT : isLast ? INK : null;
                    return (
                      <View key={i} className="flex-row items-center" style={{ height: 18 }}>
                        <View
                          className="h-[7px] w-[7px] rounded-full"
                          style={
                            dotColor
                              ? { backgroundColor: dotColor }
                              : { borderWidth: 1, borderColor: "#9A9DA1" }
                          }
                        />
                        <Text
                          numberOfLines={1}
                          style={{ fontFamily: ARCHIVO, fontSize: 11, color: INK, marginLeft: 8, flex: 1 }}
                        >
                          {step}
                        </Text>
                      </View>
                    );
                  })}
                </View>}

                {/* accessibility note (23:4) — stated only when the route's
                    level changes really are all step-free lifts */}
                {multiFloorPreview && avoidStairs && transitionKinds.length > 0 && transitionKinds.every((k) => k === "lift") && (
                  <Text style={{ fontFamily: ARCHIVO, fontSize: 10, color: INK2, marginTop: 6 }}>
                    Lift route — step-free level changes
                  </Text>
                )}

                {/* enter active guidance (23:5) — banner + progress card;
                    the route stays static, no simulated walking */}
                {!current && (
                  <>
                  <Pressable onPress={() => router.push("/locate")} accessibilityRole="button" className="items-center justify-center rounded-[10px]" style={{ height: 38, marginTop: 10, borderWidth: 1, borderColor: ACCENT }}>
                    <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: ACCENT }}>Set location with camera</Text>
                  </Pressable>
                  <Pressable onPress={() => setManualMode(true)} accessibilityRole="button" className="items-center justify-center rounded-[10px]" style={{ height: 38, marginTop: 8, borderWidth: 1, borderColor: HAIR }}><Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: INK }}>Select location manually</Text></Pressable>
                  </>
                )}
                <Pressable
                  onPress={startWalking}
                  disabled={!route}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !route }}
                  className="items-center justify-center rounded-[10px]"
                  style={{ backgroundColor: route ? ACCENT : HAIR, height: 38, marginTop: 10 }}
                >
                  <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: "#FFFFFF" }}>
                    Start walking
                  </Text>
                </Pressable>
              </View>
            ) : selectedPlace ? (
              /* place card (Map — Rest 3:14): r16 card at 16,648 358×114 —
                 name +17, tags +38, category line +65, mono source +87 */
              <View
                className="rounded-[16px] bg-white pb-[19px]"
                style={{ marginHorizontal: -4, paddingTop: 17, paddingHorizontal: 16, borderWidth: 1, borderColor: HAIR, shadowColor: "#141517", shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}
              >
              <View className="flex-row items-center justify-between">
                <View className="flex-1">
                  <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 15, color: INK }}>
                    {selectedPlace.name}
                  </Text>
                  <View className="flex-row gap-1.5" style={{ marginTop: 5 }}>
                    {open && (
                      <Tag
                        label={open.open ? "OPEN NOW" : "CLOSED"}
                        tone={open.open ? "accent" : "quiet"}
                      />
                    )}
                    {selectedPlace.accessible && <Tag label="STEP-FREE" tone="accent" />}
                    <Tag label={`LEVEL ${selectedPlace.floor}`} tone="outline" />
                  </View>
                </View>
                <Pressable
                  onPress={() => planRoute(selectedPlace.id)}
                  className="items-center rounded-[10px]"
                  style={{ backgroundColor: ACCENT, paddingVertical: 10, paddingHorizontal: 18 }}
                >
                  <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: "#FFFFFF" }}>
                    Route
                  </Text>
                </Pressable>
              </View>
              <Text
                style={{ fontFamily: ARCHIVO, fontSize: 11.5, color: INK2, marginTop: 11 }}
              >
                {(CATEGORY_LABEL[selectedPlace.category] ?? selectedPlace.category)}
                {selectedPlace.hours ? ` · Open ${selectedPlace.hours}` : ""}
              </Text>
              <Text
                style={{
                  fontFamily: MONO,
                  fontSize: 8,
                  letterSpacing: 1,
                  color: INK3,
                  marginTop: 8,
                }}
              >
                {selectedPlace.source === "bud.hu"
                  ? "SOURCE BUD.HU · WALKING TIME ESTIMATED"
                  : "DEMO DATASET · WALKING TIME ESTIMATED"}
              </Text>
              </View>
            ) : null}
        </View>}
      </View>
      )}

      {/* active guidance (23:5) — instruction banner (25:175, 358×64 at
          top 100) + progress card (25:185, 358×168, 16 px bottom inset);
          the collapsed Floor selector stays (bottom 12 px above the card),
          the camera-entry button does not — Recalibrate opens the camera
          flow instead. */}
      {activeNav && nav && !manualMode && (
        <>
          <View
            className="absolute items-end"
            style={{ right: 16, bottom: 196 }}
            pointerEvents="box-none"
          >
            <FloorSelector />
          </View>

          {/* instruction banner */}
          <View
            className="absolute left-4 right-4"
            style={{
              top: 100,
              height: 64,
              backgroundColor: INK,
              borderRadius: 14,
              shadowColor: "#24262B",
              shadowOpacity: 0.22,
              shadowRadius: 20,
              shadowOffset: { width: 0, height: 8 },
              elevation: 8,
            }}
          >
            <View style={{ position: "absolute", left: 16, top: 22 }}>
              <ArrowUpGlyph />
            </View>
            <Text
              style={{
                position: "absolute",
                left: 46,
                top: 14,
                fontFamily: ARCHIVO_SB,
                fontSize: 14,
                color: "#FFFFFF",
              }}
            >
              Continue straight
            </Text>
            <Text
              numberOfLines={1}
              style={{
                position: "absolute",
                left: 46,
                right: 120,
                top: 36,
                fontFamily: ARCHIVO,
                fontSize: 11,
                color: "rgba(255,255,255,0.7)",
              }}
            >
              {`${nav.remainingM} m to ${nav.destName}${nav.zoneShort ? ` · ${nav.zoneShort}` : ""}`}
            </Text>
            <View
              className="flex-row items-center"
              style={{
                position: "absolute",
                right: 14,
                top: 8,
                height: 22,
                paddingLeft: 8,
                borderRadius: 11,
                backgroundColor: "rgba(255,255,255,0.16)",
              }}
            >
              <CamGlyph size={11} />
              <Text
                style={{
                  fontFamily: MONO,
                  fontSize: 8,
                  letterSpacing: 0.6,
                  color: "#FFFFFF",
                  marginLeft: 5,
                }}
              >
                MANUAL
              </Text>
            </View>
          </View>

          {/* progress card */}
          <View
            className="absolute left-4 right-4"
            style={{
              bottom: 16,
              height: 168,
              backgroundColor: "#FFFFFF",
              borderRadius: 16,
              borderWidth: 1,
              borderColor: HAIR,
              shadowColor: "#24262B",
              shadowOpacity: 0.1,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: 8 },
              elevation: 6,
            }}
          >
            <Text
              style={{
                position: "absolute",
                left: 16,
                top: 15,
                fontFamily: ARCHIVO_SB,
                fontSize: 15,
                color: INK,
              }}
            >
              {nav.destName}
            </Text>
            <Text
              style={{
                position: "absolute",
                left: 16,
                top: 39,
                fontFamily: ARCHIVO,
                fontSize: 11,
                color: INK2,
              }}
            >
              {`Arrive ~${nav.arriveAt} · ${nav.minutesLeft} min left`}
            </Text>
            <View
              style={{
                position: "absolute",
                left: 16,
                right: 16,
                top: 65,
                height: 6,
                borderRadius: 3,
                backgroundColor: "#E7E6E2",
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${nav.pct}%` as `${number}%`,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: ACCENT,
                }}
              />
            </View>
            <Text
              style={{
                position: "absolute",
                left: 16,
                top: 77,
                fontFamily: MONO,
                fontSize: 8,
                letterSpacing: 0.5,
                color: INK3,
              }}
            >
              {`${nav.pct}%`}
            </Text>
            {nav.nextStep && (
              <>
                <View
                  style={{
                    position: "absolute",
                    left: 18,
                    top: 99,
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: ACCENT,
                  }}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    position: "absolute",
                    left: 32,
                    right: 16,
                    top: 96,
                    fontFamily: ARCHIVO,
                    fontSize: 11,
                    color: INK,
                  }}
                >
                  {`Next: ${nav.nextStep}`}
                </Text>
              </>
            )}
            <Pressable
              onPress={cancelPreview}
              className="items-center justify-center"
              style={{
                position: "absolute",
                left: 16,
                top: 119,
                width: 104,
                height: 38,
                borderRadius: 10,
                backgroundColor: "#F1F0ED",
                borderWidth: 1,
                borderColor: HAIR,
              }}
            >
              <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: INK }}>
                End
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push("/locate")}
              className="flex-row items-center"
              style={{
                position: "absolute",
                left: 128,
                top: 119,
                width: 146,
                height: 38,
                paddingLeft: 11,
                borderRadius: 10,
                backgroundColor: "#FFFFFF",
                borderWidth: 1,
                borderColor: ACCENT,
              }}
            >
              <CamGlyph size={14} color={ACCENT} />
              <Text
                style={{
                  fontFamily: ARCHIVO_M,
                  fontSize: 13,
                  color: ACCENT,
                  marginLeft: 6,
                }}
              >
                Recalibrate
              </Text>
            </Pressable>
          </View>
        </>
      )}

      {/* dark read-back toast (75:152) — rests on the bottom card line */}
      {toast && (
        <View
          className="absolute left-4 right-4 rounded-[14px] px-4 py-3"
          style={{ bottom: 80, backgroundColor: INK }}
          pointerEvents="none"
        >
          <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 13, color: "#FFFFFF" }}>
            {toast.title}
          </Text>
          {toast.sub && (
            <Text style={{ fontFamily: ARCHIVO, fontSize: 11, color: "#B8BABD", marginTop: 2 }}>
              {toast.sub}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

/**
 * Locate screen — camera localization ladder, styled after the approved
 * camera frames (9:4 scanning/found, 60:177 possible match, 60:686 permission):
 * white header with mono eyebrow over the dark viewfinder, blue corner-bracket
 * reticle, mono caption + Archivo privacy line, white action cards.
 *
 * Localization is EXPLICIT — never simulated: with the backend configured the
 * captured frame goes to POST /api/locate; otherwise the user explicitly picks
 * the sign they see (demo mode) and the app treats it as the vision result.
 * The found card states the provenance ("estimated from camera + plan").
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Path } from "react-native-svg";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useMapStore } from "../store/mapStore";
import { USE_LOCAL_DATA } from "../config";
import { locate } from "../api/client";
import type { LocateResponse, Place } from "../types";

const INK = "#23272B";
const INK2 = "#6E7276";
const INK3 = "#9A9DA1";
const HAIR = "#C7C5BF";
const ACCENT = "#1E56E8";
const MONO = "FragmentMono_400Regular";

const ARCHIVO = "Archivo_400Regular";
const ARCHIVO_M = "Archivo_500Medium";
const ARCHIVO_SB = "Archivo_600SemiBold";

/** Viewfinder height per the 9:4 frame: 844 − 88 header − 280 card zone. */
const VIEWPORT_H = 488;

/** Signs the demo picker / low-confidence fallback offers. */
function signChoices(places: Place[]) {
  return places.filter(
    (p) => p.category === "gate" || p.category === "info",
  );
}

/** Blue corner-bracket reticle (9:4). */
function Reticle({ muted = false }: { muted?: boolean }) {
  const c = muted ? INK3 : ACCENT;
  const arm = 16;
  const w = 2.5;
  return (
    <Svg width={200} height={116} viewBox="0 0 200 116" fill="none">
      <Path d={`M2 ${2 + arm} V6 Q2 2 6 2 H${2 + arm}`} stroke={c} strokeWidth={w} strokeLinecap="round" />
      <Path d={`M${198 - arm} 2 H194 Q198 2 198 6 V${2 + arm}`} stroke={c} strokeWidth={w} strokeLinecap="round" />
      <Path d={`M198 ${114 - arm} V110 Q198 114 194 114 H${198 - arm}`} stroke={c} strokeWidth={w} strokeLinecap="round" />
      <Path d={`M2 ${114 - arm} V110 Q2 114 6 114 H${2 + arm}`} stroke={c} strokeWidth={w} strokeLinecap="round" />
    </Svg>
  );
}

type Phase = "camera" | "picker" | "confirm" | "found";

export default function LocateScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const {
    places,
    updateLocation,
    setManualMode,
    showToast,
    setFloor,
  } = useMapStore();

  const [phase, setPhase] = useState<Phase>("camera");
  const [locating, setLocating] = useState(false);
  const [pending, setPending] = useState<LocateResponse | null>(null);
  const [resolved, setResolved] = useState<{ place: Place; read: string } | null>(
    null,
  );
  const [backendError, setBackendError] = useState<string | null>(null);

  useEffect(() => {
    if (permission === null) return;
    if (!permission.granted) requestPermission();
  }, [permission, requestPermission]);

  /** Map the vision result to a place; null when it resolves to nothing. */
  const placeFor = useCallback(
    (res: LocateResponse): Place | null =>
      (res.place_id ? places.find((p) => p.id === res.place_id) : undefined) ??
      (res.node_id ? places.find((p) => p.node_id === res.node_id) : undefined) ??
      (typeof res.lat === 'number' && typeof res.lon === 'number' && typeof res.floor === 'number' ? { id: 'camera-location', name: 'Current location', category: 'info', node_id: '', x: res.lon, y: res.lat, floor: res.floor, zone: 'unknown', source: 'camera' } : undefined) ??
      null,
    [places],
  );

  const applyResolution = useCallback(
    (place: Place, read: string) => {
      // explicit localization result; updateLocation recalculates a displayed
      // route when a destination is already known (incl. one parked by the
      // Route flow — planRoute runs automatically on this update)
      const s = useMapStore.getState();
      const routedTo = s.pendingDestPlaceId
        ? s.places.find((p) => p.id === s.pendingDestPlaceId)
        : null;
      updateLocation({ x: place.x, y: place.y, floor: place.floor });
      setFloor(place.floor);
      showToast({
        title: `You're near ${place.name}`,
        sub: routedTo
          ? `Route to ${routedTo.name} is ready · L${place.floor}`
          : `Read from the sign: "${read}" · L${place.floor}`,
      });
      router.back();
    },
    [updateLocation, setFloor, showToast, router],
  );

  const captureAndLocate = useCallback(async () => {
    setLocating(true);
    setBackendError(null);
    try {
      if (!USE_LOCAL_DATA) {
        const shot = await cameraRef.current?.takePictureAsync({
          quality: 0.6,
        });
        if (shot?.uri) {
          const res = await locate({
            uri: shot.uri,
            name: "frame.jpg",
            type: "image/jpeg",
          });
          setLocating(false);
          const place = placeFor(res);
          if (res.confidence === "high" && place) {
            setResolved({ place, read: res.read_text });
            setPhase("found");
          } else {
            if (place) { setPending(res); setPhase("confirm"); }
            else { showToast({ title: "Position not recognized", sub: "Select your position on the map." }); setManualMode(true); router.back(); }
          }
          return;
        } else throw new Error("Camera capture failed");
      }
      setLocating(false);
      showToast({ title: "Camera localization unavailable", sub: "Select your position on the map." });
      setManualMode(true);
      router.back();
    } catch (e) {
      setLocating(false);
      setBackendError(e instanceof Error ? e.message : "Vision service unreachable");
      showToast({ title: "Camera localization unavailable", sub: "Select your position on the map." });
      setManualMode(true);
      router.back();
    }
  }, [placeFor, router, setManualMode, showToast]);

  /* --- permission denied (60:686) ---------------------------------------- */
  if (permission === null || !permission.granted) {
    return (
      <View className="flex-1 bg-viewport">
        <Header onClose={() => router.back()} />
        <View className="flex-1 items-center justify-center px-6">
          <Reticle muted />
        </View>
        <View
          className="mx-4 rounded-2xl bg-white p-4"
          style={{ marginBottom: 60, borderWidth: 1, borderColor: HAIR }}
        >
          <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 15, color: INK }}>
            Camera is turned off
          </Text>
          <Text
            style={{ fontFamily: ARCHIVO, fontSize: 12.5, color: INK2, marginTop: 4 }}
          >
            Allow camera access to read the signs around you — or set your
            position on the map instead.
          </Text>
          <View className="mt-4 flex-row gap-3">
            <Pressable
              onPress={() => {
                setManualMode(true);
                router.back();
              }}
              className="flex-1 items-center rounded-[10px]"
              style={{ backgroundColor: ACCENT, paddingVertical: 12 }}
            >
              <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: "#FFFFFF" }}>
                Select on map
              </Text>
            </Pressable>
            <Pressable
              onPress={requestPermission}
              className="flex-1 items-center rounded-[10px] bg-white"
              style={{ borderWidth: 1, borderColor: HAIR, paddingVertical: 12 }}
            >
              <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: INK }}>
                Try again
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  const showCaptions = phase === "camera" || phase === "found";

  return (
    <View className="flex-1 bg-viewport">
      {/* viewfinder — full height while scanning; in the found state the
          frame shows the feed from 88→576 with a dark card zone below */}
      {phase === "camera" || phase === "found" ? (
        <View
          style={
            phase === "found"
              ? { height: VIEWPORT_H + 88, overflow: "hidden" }
              : { flex: 1, overflow: "hidden" }
          }
        >
          <CameraView ref={cameraRef} style={{ flex: 1 }} facing="back" />
        </View>
      ) : (
        <View className="flex-1 bg-viewport" />
      )}

      <Header onClose={() => router.back()} />

      {/* reticle + captions (9:4) — reticle centred in the 488 px viewport,
          captions in its lower band (design: y 332 / y 528) */}
      {showCaptions && (
        <View
          className="absolute left-0 right-0 items-center"
          pointerEvents="box-none"
        >
          <View style={{ marginTop: 274 }}>
            <Reticle muted={!!backendError} />
          </View>
          <Text
            style={{
              fontFamily: MONO,
              fontSize: 9,
              letterSpacing: 1.2,
              color: "rgba(255,255,255,0.75)",
              marginTop: 138,
            }}
          >
            {backendError
              ? "CAMERA READ FAILED"
              : "POINT AT A GATE SIGN OR DIRECTORY"}
          </Text>
          <Text
            style={{
              fontFamily: ARCHIVO,
              fontSize: 11,
              color: "rgba(255,255,255,0.55)",
              marginTop: 6,
            }}
          >
            The airport plan stays on your device
          </Text>
        </View>
      )}

      {/* capture controls */}
      {phase === "camera" && (
        <View className="absolute bottom-12 left-0 right-0 items-center">
          <Pressable
            onPress={captureAndLocate}
            disabled={locating}
            className="h-[72px] w-[72px] items-center justify-center rounded-full"
            style={{ borderWidth: 4, borderColor: "rgba(255,255,255,0.9)" }}
          >
            <View className="h-14 w-14 rounded-full bg-white" />
          </Pressable>
          <Pressable
            onPress={() => {
              setManualMode(true);
              router.back();
            }}
            className="mt-4"
          >
            <Text
              style={{
                fontFamily: ARCHIVO,
                fontSize: 12,
                color: "rgba(255,255,255,0.75)",
              }}
            >
              Set position manually instead
            </Text>
          </Pressable>
        </View>
      )}

      {/* demo sign picker / low-confidence manual fallback — bottom sheet */}
      {phase === "picker" && (
        <View
          className="absolute bottom-0 left-0 right-0 rounded-t-[20px] bg-white px-4 pt-2"
          style={{ maxHeight: "62%", borderWidth: 1, borderColor: HAIR, borderBottomWidth: 0 }}
        >
          <View className="mb-3 items-center">
            <View className="h-1 w-9 rounded-full" style={{ backgroundColor: HAIR }} />
          </View>
          <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 15, color: INK }}>
            Which sign do you see?
          </Text>
          <Text style={{ fontFamily: ARCHIVO, fontSize: 12.5, color: INK2, marginTop: 3 }}>
            {backendError ?? "Demo mode: pick the sign in front of you"}
          </Text>
          <ScrollView className="mt-2" style={{ maxHeight: 300 }}>
            {signChoices(places).map((p) => (
              <Pressable
                key={p.id}
                onPress={() => {
                  setPending({
                    place_id: p.id,
                    node_id: p.node_id,
                    read_text: `${p.name} · L${p.floor}`,
                    confidence: "medium",
                  });
                  setPhase("confirm");
                }}
                className="flex-row items-center justify-between py-3"
                style={{ borderBottomWidth: 1, borderBottomColor: "#ECEAE6" }}
              >
                <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: INK }}>
                  {p.name}
                </Text>
                <Text style={{ fontFamily: MONO, fontSize: 10, color: INK3 }}>
                  L{p.floor}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable onPress={() => setPhase("camera")} className="mb-5 mt-3 self-start">
            <Text style={{ fontFamily: ARCHIVO_M, fontSize: 12, color: ACCENT }}>
              Back to camera
            </Text>
          </Pressable>
        </View>
      )}

      {/* medium rung — "Is this your sign?" (60:177) */}
      {phase === "confirm" && pending && (
        <View
          className="absolute bottom-4 left-4 right-4 rounded-2xl bg-white p-4"
          style={{ borderWidth: 1, borderColor: HAIR }}
        >
          <Text style={{ fontFamily: MONO, fontSize: 8, letterSpacing: 0.8, color: INK3 }}>
            POSSIBLE MATCH
          </Text>
          <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 15, color: INK, marginTop: 4 }}>
            Is this your sign?
          </Text>
          <Text style={{ fontFamily: ARCHIVO, fontSize: 12.5, color: INK2, marginTop: 4 }}>
            Read: {pending.read_text}
          </Text>
          <View className="mt-4 flex-row gap-3">
            <Pressable
              onPress={() => {
                const place = placeFor(pending);
                if (!place) {
                  showToast({ title: "Position unknown — set it manually" });
                  setManualMode(true);
                  router.back();
                  return;
                }
                setResolved({ place, read: pending.read_text });
                setPhase("found");
              }}
              className="flex-1 items-center rounded-[10px]"
              style={{ backgroundColor: ACCENT, paddingVertical: 12 }}
            >
              <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: "#FFFFFF" }}>
                Yes, that's it
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setPhase("camera")}
              className="flex-1 items-center rounded-[10px] bg-white"
              style={{ borderWidth: 1, borderColor: HAIR, paddingVertical: 12 }}
            >
              <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: INK }}>
                No — retry
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* high-confidence rung — "Position found" (9:4): viewport shrinks to
          488 px, the read stays explicit (demo pick or backend vision result) */}
      {phase === "found" && resolved && (
        <View
          className="absolute bottom-0 left-0 right-0 items-center"
          style={{ top: VIEWPORT_H + 88, backgroundColor: "#191C1F" }}
        >
          <View
            className="mx-4 rounded-2xl bg-white p-4"
            style={{ marginTop: 29, borderWidth: 1, borderColor: HAIR, alignSelf: "stretch" }}
          >
            <View className="flex-row items-center">
              <View className="mr-2 h-2 w-2 rounded-full" style={{ backgroundColor: ACCENT }} />
              <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 15, color: INK }}>
                Position found
              </Text>
            </View>
            <Text style={{ fontFamily: ARCHIVO, fontSize: 12.5, color: INK2, marginTop: 6 }}>
              {resolved.place.name} · Level {resolved.place.floor} · read from sign
            </Text>
            <Text
              style={{
                fontFamily: MONO,
                fontSize: 7,
                letterSpacing: 0.8,
                color: INK3,
                marginTop: 8,
              }}
            >
              ESTIMATED FROM CAMERA + PLAN · VERIFY WITH SIGNAGE
            </Text>
            <View className="mt-4 flex-row gap-3">
              <Pressable
                onPress={() => applyResolution(resolved.place, resolved.read)}
                className="flex-1 items-center rounded-[10px]"
                style={{ backgroundColor: ACCENT, paddingVertical: 12 }}
              >
                <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: "#FFFFFF" }}>
                  Show on map
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setResolved(null);
                  setPhase("camera");
                }}
                className="items-center rounded-[10px] bg-white"
                style={{ borderWidth: 1, borderColor: HAIR, paddingVertical: 12, paddingHorizontal: 24 }}
              >
                <Text style={{ fontFamily: ARCHIVO_M, fontSize: 13, color: INK }}>
                  Retry
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

/* --- camera header (9:4): close + WHERE AM I? + mono eyebrow --------------- */

function Header({ onClose }: { onClose: () => void }) {
  return (
    <View
      className="absolute left-0 right-0 top-0 h-[88px] flex-row items-center px-4"
      style={{ backgroundColor: "rgba(255,255,255,0.92)", paddingTop: 20 }}
      pointerEvents="box-none"
    >
      <Pressable
        onPress={onClose}
        className="h-8 w-8 items-center justify-center rounded-full bg-white"
        style={{ borderWidth: 1, borderColor: HAIR }}
      >
        <Svg width={10} height={10} viewBox="0 0 10 10">
          <Path d="M1 1l8 8M9 1 1 9" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
        </Svg>
      </Pressable>
      <View className="ml-2.5">
        <Text style={{ fontFamily: ARCHIVO_SB, fontSize: 13, letterSpacing: 0.3, color: INK }}>
          WHERE AM I?
        </Text>
        <Text style={{ fontFamily: MONO, fontSize: 8, letterSpacing: 0.8, color: INK3, marginTop: 3 }}>
          CAMERA LOCALIZATION
        </Text>
      </View>
    </View>
  );
}

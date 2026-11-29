"""
Приклад: як фронт малює схематичну карту BUD.

Це ДОВІДКА, а не робочий екран проєкту. Скопіюйте потрібні частини в
`src/app/(tabs)/map.tsx`. Контракт описаний у `docs/map.md`.

Залежності: жодних понад наявні в app/package.json.
  - expo-image          (рендерить SVG і на web, і на native)
  - react-native-gesture-handler + reanimated (зум/панорама, якщо треба)
"""
from __future__ import annotations

# Цей файл — Python-рядок лише щоб лежати поруч із рештою tools/.
# Нижче — TypeScript-приклад у вигляді коментаря.

EXAMPLE = r'''
// ───────────────────────────────────────────────────────────────────────────
// src/api.ts
// ───────────────────────────────────────────────────────────────────────────
export interface MapFeature {
  id: string;
  kind: "zone_area" | "corridor" | "control" | "gate" | "place" | "connector";
  level: number;
  polygon?: [number, number][];
  polyline?: [number, number][];
  point?: [number, number];
  rect?: [number, number, number, number];
  width?: number;
  zone?: string;
  category?: string;
  name?: string;
  place_id?: string;
  connector?: string;
}

export interface MapFloor {
  level: number;
  label: string;
  background: string;
  bounds: [number, number, number, number];
  places: number;
  nodes: number;
}

export interface TerminalMap {
  version: number;
  airport: string;
  attribution: string;
  projection: {
    crs: string;
    plan_width: number;
    plan_height: number;
    meters_per_pixel: number;
  };
  floors: MapFloor[];
  features: MapFeature[];
  places: Place[];
  nodes: { id: string; x: number; y: number; floor: number; zone: string }[];
  legend: { category: string; color: string }[];
}

export function getMap(airport = "BUD"): Promise<TerminalMap> {
  if (USE_MOCKS) {
    return waitAndReturn(mapMock as TerminalMap);
  }
  return getJson(`/api/map/${airport}`);
}


// ───────────────────────────────────────────────────────────────────────────
// src/app/(tabs)/map.tsx  — мінімальна версія
// ───────────────────────────────────────────────────────────────────────────
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";

import { API_URL, getMap, type TerminalMap } from "@/api";

export default function MapScreen() {
  const [map, setMap] = useState<TerminalMap | null>(null);
  const [level, setLevel] = useState(1);
  const { width } = useWindowDimensions();

  useEffect(() => {
    getMap().then(setMap).catch(() => setMap(null));
  }, []);

  if (!map) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <Text className="text-muted">Loading map…</Text>
      </View>
    );
  }

  const W = map.projection.plan_width;
  const H = map.projection.plan_height;
  const floor = map.floors.find((f) => f.level === level) ?? map.floors[0];
  const features = map.features.filter((f) => f.level === level);

  // SVG і маркери живуть в одній системі координат -> масштабуються разом
  return (
    <View className="flex-1 bg-surface">
      <View style={{ width, aspectRatio: W / H }}>
        <Image
          source={{ uri: `${API_URL}${floor.background}` }}
          style={{ position: "absolute", width: "100%", height: "100%" }}
          contentFit="contain"
        />

        {features
          .filter((f) => f.kind === "gate" && f.rect)
          .map((f) => {
            const [x, y, w, h] = f.rect!;
            return (
              <View
                key={f.id}
                style={{
                  position: "absolute",
                  left: `${(x / W) * 100}%`,
                  top: `${(y / H) * 100}%`,
                  width: `${(w / W) * 100}%`,
                  height: `${(h / H) * 100}%`,
                }}
              />
            );
          })}
      </View>

      <Text className="mt-2 text-center text-xs text-muted">{map.attribution}</Text>

      <View className="flex-row justify-center gap-2 px-4">
        {map.floors.map((f) => (
          <Text
            key={f.level}
            onPress={() => setLevel(f.level)}
            className={
              "rounded-full px-4 py-2 text-sm font-semibold " +
              (f.level === level ? "bg-ink text-white" : "bg-bg text-muted")
            }
          >
            {f.label}
          </Text>
        ))}
      </View>
    </View>
  );
}


// ───────────────────────────────────────────────────────────────────────────
// Підсвітити маршрут (відповідь /api/route приходить уже в цих пікселях)
// ───────────────────────────────────────────────────────────────────────────
function routePoints(route: Route): string {
  return route.path
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`)
    .join(" ");
}
// => <Svg><Path d={routePoints(route)} .../></Svg>  (потрібен react-native-svg)
//    або намалюйте кожен сегмент як <View> з абсолютним позиціюванням + rotate.
'''


if __name__ == "__main__":
    print(EXAMPLE)

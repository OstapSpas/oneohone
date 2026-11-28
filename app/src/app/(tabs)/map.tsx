import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getPlaces } from "@/api";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import type { Place } from "@/types";

function splitIds(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value.split(",");
}

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const topPadding = insets.top + 16;
  const params = useLocalSearchParams<{ places?: string; routeTo?: string }>();
  const [requestedPlaces, setRequestedPlaces] = useState<Place[]>([]);

  const placeIds = splitIds(params.places);
  if (params.routeTo) {
    placeIds.push(params.routeTo);
  }
  const placeIdsKey = placeIds.join(",");

  useEffect(() => {
    if (placeIdsKey === "") {
      setRequestedPlaces([]);
      return;
    }
    const ids = placeIdsKey.split(",");
    getPlaces()
      .then((places) => setRequestedPlaces(places.filter((place) => ids.includes(place.id))))
      .catch(() => setRequestedPlaces([]));
  }, [placeIdsKey]);

  return (
    <View className="flex-1 bg-bg px-5" style={{ paddingTop: topPadding }}>
      <Text className="font-inter-extrabold text-[26px] tracking-[-0.6px] text-ink">Map</Text>

      <View className="mt-5 flex-1 items-center justify-center gap-3 rounded-card border-2 border-dashed border-line bg-card p-6">
        <Icon name="map" color="muted" size={48} />
        <Text className="font-inter-bold text-[18px] text-ink">Terminal map is coming soon</Text>
        <Text className="text-center font-inter text-[15px] text-muted">The interactive airport map will appear here.</Text>
      </View>

      {requestedPlaces.length > 0 ? (
        <Card className="mb-4 mt-4 gap-2">
          <Text className="font-mono text-[11px] uppercase tracking-[1.4px] text-muted">
            {params.routeTo ? "Route to" : "Places"}
          </Text>
          {requestedPlaces.map((place) => (
            <Text key={place.id} className="font-inter-semibold text-[16px] text-ink">
              {place.name}
            </Text>
          ))}
        </Card>
      ) : (
        <View className="mb-4" />
      )}
    </View>
  );
}

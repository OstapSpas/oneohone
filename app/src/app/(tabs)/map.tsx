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
    <View className="flex-1 bg-surface px-5" style={{ paddingTop: insets.top + 24 }}>
      <Text className="text-4xl font-bold text-ink">Map</Text>

      <View className="mt-5 flex-1 items-center justify-center gap-3 rounded-card border-2 border-dashed border-border bg-bg p-6">
        <Icon name="map" color="muted" size={48} />
        <Text className="text-xl font-semibold text-ink">Terminal map is coming soon</Text>
        <Text className="text-center text-base text-muted">The interactive airport map will appear here.</Text>
      </View>

      {requestedPlaces.length > 0 ? (
        <Card className="mb-32 mt-4 gap-2">
          <Text className="text-sm font-semibold uppercase tracking-wider text-muted">
            {params.routeTo ? "Route to" : "Places"}
          </Text>
          {requestedPlaces.map((place) => (
            <Text key={place.id} className="text-lg font-semibold text-ink">
              {place.name}
            </Text>
          ))}
        </Card>
      ) : (
        <View className="mb-32" />
      )}
    </View>
  );
}

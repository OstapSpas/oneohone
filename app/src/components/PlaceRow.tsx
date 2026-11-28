import { Pressable, Text, View } from "react-native";

import { isOpenNow } from "@/format";
import type { Place } from "@/types";

interface PlaceRowProps {
  place: Place;
  minutes: number | null;
  onPress?: () => void;
}

function placeSubtitle(place: Place): string {
  if (place.description) {
    return place.description;
  }
  if (place.floor === 2) {
    return "Upper floor";
  }
  return "Ground floor";
}

export function PlaceRow({ place, minutes, onPress }: PlaceRowProps) {
  const open = isOpenNow(place.hours);
  const minutesText = minutes === null ? "–" : `${Math.round(minutes)}′`;

  return (
    <Pressable onPress={onPress} className="flex-row items-center gap-4 rounded-card bg-bg p-4 active:opacity-80">
      <View className="h-12 w-12 items-center justify-center rounded-xl bg-primary-soft">
        <Text className="text-base font-bold text-primary">{minutesText}</Text>
      </View>
      <View className="flex-1">
        <Text className="text-lg font-semibold text-ink">{place.name}</Text>
        <Text className="text-sm text-muted" numberOfLines={1}>
          {placeSubtitle(place)}
        </Text>
      </View>
      <Text className={`text-sm font-semibold ${open ? "text-success-text" : "text-muted"}`}>
        {open ? "Open" : "Closed"}
      </Text>
    </Pressable>
  );
}

import { Pressable, Text, View } from "react-native";

import { CATEGORY_LOOKS, CategoryIcon } from "@/components/CategoryIcon";
import { PlaceInfo } from "@/components/PlaceInfo";
import { PlacePhoto } from "@/components/PlacePhoto";
import type { PlaceItem } from "@/places";
import { useT } from "@/i18n/useT";

interface PlaceRowProps {
  place: PlaceItem;
  onPress?: () => void;
}

export function PlaceRow({ place, onPress }: PlaceRowProps) {
  const t = useT();
  const look = CATEGORY_LOOKS[place.kind];
  const knowsWalk = place.walkMinutes > 0;
  const label = knowsWalk ? `${place.name}, ${place.walkMinutes} min` : place.name;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="flex-row items-center gap-3 rounded-[18px] border border-line bg-card px-3 py-2.5 active:opacity-80"
    >
      <View className={`h-10 w-10 items-center justify-center overflow-hidden rounded-[13px] ${look.bgClass}`}>
        <CategoryIcon kind={place.kind} size={20} />
        <PlacePhoto uri={place.imageUrl} />
      </View>
      <View className="flex-1">
        <Text className="font-inter-bold text-[15px] text-ink" numberOfLines={1}>
          {place.name}
        </Text>
        <PlaceInfo place={place} />
      </View>
      {knowsWalk ? (
        <View className="items-center">
          <Text className="font-inter-extrabold text-[17px] text-ink">{place.walkMinutes}</Text>
          <Text className="font-mono text-[9px] text-muted">{t("minShort")}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

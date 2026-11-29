import { Text, View } from "react-native";

import { CATEGORY_LOOKS, CategoryIcon } from "@/components/CategoryIcon";
import { PlaceInfo } from "@/components/PlaceInfo";
import { PlacePhoto } from "@/components/PlacePhoto";
import { PressScale } from "@/components/PressScale";
import type { PlaceFit } from "@/placeFit";
import type { PlaceItem } from "@/places";
import { useT } from "@/i18n/useT";

const BADGE_TEXT_CLASS = "font-mono text-[9.5px] uppercase tracking-[0.8px]";

function FitBadge({ placeFit }: { placeFit: PlaceFit }) {
  const t = useT();
  if (placeFit.fit === "no") {
    return null;
  }
  const isFit = placeFit.fit === "fits";
  const text = isFit ? t("fitsMinutes", { minutes: placeFit.totalMinutes }) : t("tightMinutes", { minutes: placeFit.totalMinutes });
  const colorClass = isFit ? "text-green-dark" : "text-orange-dark";
  return (
    <View className="absolute left-2.5 top-2.5 rounded-[9px] bg-card px-2 py-1">
      <Text className={`${BADGE_TEXT_CLASS} ${colorClass}`}>{text}</Text>
    </View>
  );
}

interface PlaceCardProps {
  place: PlaceItem;
  placeFit: PlaceFit | null;
  onPress: () => void;
}

export function PlaceCard({ place, placeFit, onPress }: PlaceCardProps) {
  const look = CATEGORY_LOOKS[place.kind];
  const knowsWalk = place.walkMinutes > 0;
  const label = knowsWalk ? `${place.name}, ${place.walkMinutes} min` : place.name;
  return (
    <PressScale scale={0.98} onPress={onPress} className="w-[196px]" accessibilityLabel={label}>
      <View className={`h-[112px] items-center justify-center overflow-hidden rounded-[20px] ${look.bgClass}`}>
        <View className="absolute -bottom-5 -right-4 opacity-15">
          <CategoryIcon kind={place.kind} size={100} />
        </View>
        <CategoryIcon kind={place.kind} size={40} />
        <PlacePhoto uri={place.imageUrl} credit={place.imageCredit} />
        {placeFit ? <FitBadge placeFit={placeFit} /> : null}
        {knowsWalk ? (
          <View className="absolute bottom-2.5 right-2.5 rounded-[9px] bg-ink px-2 py-1">
            <Text className={`${BADGE_TEXT_CLASS} text-white`}>{`${place.walkMinutes} min`}</Text>
          </View>
        ) : null}
      </View>
      <Text className="mt-2 font-inter-bold text-[15px] text-ink" numberOfLines={1}>
        {place.name}
      </Text>
      <PlaceInfo place={place} />
    </PressScale>
  );
}

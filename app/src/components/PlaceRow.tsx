import { Pressable, Text, View } from "react-native";

import { Icon, type IconColor, type IconName } from "@/components/Icon";
import { openingText } from "@/format";
import type { Place, PlaceCategory } from "@/types";

export interface CategoryLook {
  icon: IconName;
  color: IconColor;
  boxClass: string;
}

const DEFAULT_LOOK: CategoryLook = { icon: "pin", color: "blue", boxClass: "bg-blue-soft" };

const CATEGORY_LOOKS: Partial<Record<PlaceCategory, CategoryLook>> = {
  cafe: { icon: "coffee", color: "peach", boxClass: "bg-peach-soft" },
  food: { icon: "utensils", color: "peach", boxClass: "bg-peach-soft" },
  pharmacy: { icon: "plus", color: "green-dark", boxClass: "bg-green-soft" },
  prm_assist: { icon: "wheelchair", color: "purple", boxClass: "bg-purple-soft" },
  luggage_storage: { icon: "luggage", color: "sand", boxClass: "bg-sand-soft" },
  gate: { icon: "gate", color: "ink", boxClass: "bg-gate" },
};

export function categoryLook(category: PlaceCategory): CategoryLook {
  return CATEGORY_LOOKS[category] ?? DEFAULT_LOOK;
}

interface PlaceRowProps {
  place: Place;
  minutes: number | null;
  onPress?: () => void;
}

export function PlaceRow({ place, minutes, onPress }: PlaceRowProps) {
  const look = categoryLook(place.category);
  return (
    <Pressable onPress={onPress} className="flex-row items-center gap-3 rounded-[18px] border border-line bg-card px-3 py-2.5 active:opacity-80">
      <View className={`h-10 w-10 items-center justify-center rounded-[13px] ${look.boxClass}`}>
        <Icon name={look.icon} color={look.color} size={20} />
      </View>
      <View className="flex-1">
        <Text className="font-inter-bold text-[15px] text-ink" numberOfLines={1}>
          {place.name}
        </Text>
        <Text className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.6px] text-muted" numberOfLines={1}>
          {openingText(place)}
          {place.accessible ? <Text className="text-purple"> · Step-free</Text> : null}
        </Text>
      </View>
      <View className="items-center">
        <Text className="font-inter-extrabold text-[17px] text-ink">{minutes === null ? "–" : Math.round(minutes)}</Text>
        <Text className="font-mono text-[9px] text-muted">MIN</Text>
      </View>
    </Pressable>
  );
}

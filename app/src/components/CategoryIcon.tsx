import { Text } from "react-native";

import { Icon, type IconColor, type IconName } from "@/components/Icon";
import type { PlaceKind } from "@/places";
import type { TextKey } from "@/i18n/translate";

export interface CategoryLook {
  label: TextKey;
  icon: IconName | null;
  color: IconColor;
  bgClass: string;
  strokeWidth: number;
}

export const CATEGORY_LOOKS: Record<PlaceKind, CategoryLook> = {
  food: { label: "categoryFood", icon: "utensils", color: "cat-food", bgClass: "bg-cat-food-bg", strokeWidth: 2 },
  coffee: { label: "categoryCoffee", icon: "hotCoffee", color: "cat-coffee", bgClass: "bg-cat-coffee-bg", strokeWidth: 2 },
  shop: { label: "categoryShop", icon: "shopBag", color: "cat-shop", bgClass: "bg-cat-shop-bg", strokeWidth: 2 },
  pharmacy: { label: "categoryPharmacy", icon: "plus", color: "cat-pharmacy", bgClass: "bg-cat-pharmacy-bg", strokeWidth: 2.6 },
  wc: { label: "categoryToilets", icon: null, color: "cat-wc", bgClass: "bg-cat-wc-bg", strokeWidth: 2 },
  assist: { label: "categoryAssistance", icon: "wheelchair", color: "cat-assist", bgClass: "bg-cat-assist-bg", strokeWidth: 2 },
  lounge: { label: "categoryLounge", icon: "sofa", color: "cat-lounge", bgClass: "bg-cat-lounge-bg", strokeWidth: 2 },
  kids: { label: "categoryKids", icon: "kid", color: "cat-kids", bgClass: "bg-cat-kids-bg", strokeWidth: 2 },
  charge: { label: "categoryCharging", icon: "bolt", color: "cat-charge", bgClass: "bg-cat-charge-bg", strokeWidth: 2 },
  bakery: { label: "categoryBakery", icon: "bakery", color: "cat-bakery", bgClass: "bg-cat-bakery-bg", strokeWidth: 2 },
};

const WC_TEXT_RATIO = 0.54;

interface CategoryIconProps {
  kind: PlaceKind;
  size: number;
}

export function CategoryIcon({ kind, size }: CategoryIconProps) {
  const look = CATEGORY_LOOKS[kind];
  if (!look.icon) {
    const fontSize = Math.round(size * WC_TEXT_RATIO);
    return (
      <Text className="font-inter-extrabold tracking-[-0.5px] text-cat-wc" style={{ fontSize }}>
        WC
      </Text>
    );
  }
  return <Icon name={look.icon} color={look.color} size={size} strokeWidth={look.strokeWidth} />;
}

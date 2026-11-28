import { Text } from "react-native";

import { Icon, type IconColor, type IconName } from "@/components/Icon";
import type { PlaceKind } from "@/places";

export interface CategoryLook {
  label: string;
  icon: IconName | null;
  color: IconColor;
  bgClass: string;
  strokeWidth: number;
}

export const CATEGORY_LOOKS: Record<PlaceKind, CategoryLook> = {
  food: { label: "Food", icon: "utensils", color: "cat-food", bgClass: "bg-cat-food-bg", strokeWidth: 2 },
  coffee: { label: "Coffee", icon: "hotCoffee", color: "cat-coffee", bgClass: "bg-cat-coffee-bg", strokeWidth: 2 },
  shop: { label: "Duty free", icon: "shopBag", color: "cat-shop", bgClass: "bg-cat-shop-bg", strokeWidth: 2 },
  pharmacy: { label: "Pharmacy", icon: "plus", color: "cat-pharmacy", bgClass: "bg-cat-pharmacy-bg", strokeWidth: 2.6 },
  wc: { label: "Toilets", icon: null, color: "cat-wc", bgClass: "bg-cat-wc-bg", strokeWidth: 2 },
  assist: { label: "Assistance", icon: "wheelchair", color: "cat-assist", bgClass: "bg-cat-assist-bg", strokeWidth: 2 },
  lounge: { label: "Lounge", icon: "sofa", color: "cat-lounge", bgClass: "bg-cat-lounge-bg", strokeWidth: 2 },
  kids: { label: "Kids", icon: "kid", color: "cat-kids", bgClass: "bg-cat-kids-bg", strokeWidth: 2 },
  charge: { label: "Charging", icon: "bolt", color: "cat-charge", bgClass: "bg-cat-charge-bg", strokeWidth: 2 },
  bakery: { label: "Bakery", icon: "bakery", color: "cat-bakery", bgClass: "bg-cat-bakery-bg", strokeWidth: 2 },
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

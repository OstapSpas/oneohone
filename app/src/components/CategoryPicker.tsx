import { ScrollView, Text, View } from "react-native";

import { CATEGORY_LOOKS, CategoryIcon } from "@/components/CategoryIcon";
import { Icon } from "@/components/Icon";
import { PressScale } from "@/components/PressScale";
import type { PlaceKind } from "@/places";
import type { CategoryChoice } from "@/placeSections";
import { useT } from "@/i18n/useT";

const PICKER_KINDS: PlaceKind[] = ["food", "coffee", "shop", "pharmacy", "wc", "assist", "lounge", "kids", "charge"];

function circleClass(choice: CategoryChoice, selected: boolean): string {
  const borderClass = selected ? "border-[3px] border-blue" : "border border-line";
  if (choice === "all") {
    const background = selected ? "bg-ink" : "bg-card";
    return `${borderClass} ${background}`;
  }
  return `${borderClass} ${CATEGORY_LOOKS[choice].bgClass}`;
}

function CircleIcon({ choice, selected }: { choice: CategoryChoice; selected: boolean }) {
  if (choice === "all") {
    return <Icon name="grid" color={selected ? "white" : "ink"} size={26} />;
  }
  return <CategoryIcon kind={choice} size={26} />;
}

interface CategoryButtonProps {
  choice: CategoryChoice;
  label: string;
  selected: boolean;
  onPress: () => void;
}

function CategoryButton({ choice, label, selected, onPress }: CategoryButtonProps) {
  const ringClass = selected ? "bg-blue-ring" : "";
  const labelClass = selected ? "font-inter-bold text-blue" : "font-inter-medium text-ink";
  return (
    <PressScale scale={0.93} onPress={onPress} selected={selected} accessibilityLabel={label} className="w-[68px] items-center gap-1.5">
      <View className={`h-[68px] w-[68px] items-center justify-center rounded-full ${ringClass}`}>
        <View className={`h-[60px] w-[60px] items-center justify-center rounded-full ${circleClass(choice, selected)}`}>
          <CircleIcon choice={choice} selected={selected} />
        </View>
      </View>
      <Text className={`text-[12px] ${labelClass}`} numberOfLines={1}>
        {label}
      </Text>
    </PressScale>
  );
}

interface CategoryPickerProps {
  selected: CategoryChoice;
  onSelect: (choice: CategoryChoice) => void;
}

export function CategoryPicker({ selected, onSelect }: CategoryPickerProps) {
  const t = useT();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5" contentContainerClassName="gap-2 px-4">
      <CategoryButton choice="all" label={t("categoryAll")} selected={selected === "all"} onPress={() => onSelect("all")} />
      {PICKER_KINDS.map((kind) => (
        <CategoryButton
          key={kind}
          choice={kind}
          label={t(CATEGORY_LOOKS[kind].label)}
          selected={selected === kind}
          onPress={() => onSelect(kind)}
        />
      ))}
    </ScrollView>
  );
}

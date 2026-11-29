import { Pressable, ScrollView, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { PlaceCard } from "@/components/PlaceCard";
import type { PlaceSection } from "@/placeSections";
import { useT } from "@/i18n/useT";

export function SectionSubtitle({ text }: { text: string }) {
  return (
    <View className="mt-0.5 flex-row items-center gap-[5px]">
      <Text className="font-inter text-[12.5px] text-blue">✦</Text>
      <Text className="font-inter text-[12.5px] text-muted">{text}</Text>
    </View>
  );
}

interface PlaceSectionRowProps {
  section: PlaceSection;
  onSeeAll: () => void;
  onOpenPlace: (placeId: string) => void;
  showFit?: boolean;
}

export function PlaceSectionRow({ section, onSeeAll, onOpenPlace, showFit = true }: PlaceSectionRowProps) {
  const t = useT();
  return (
    <View>
      <View className="flex-row items-start justify-between">
        <View className="flex-1">
          <Text className="font-inter-extrabold text-[20px] tracking-[-0.4px] text-ink">{section.title}</Text>
          {section.subtitle ? <SectionSubtitle text={section.subtitle} /> : null}
        </View>
        <Pressable
          onPress={onSeeAll}
          accessibilityRole="button"
          accessibilityLabel={t("seeAllSection", { title: section.title })}
          className="flex-row items-center gap-0.5 pt-[3px] active:opacity-60"
        >
          <Text className="font-inter-bold text-[14px] text-ink">{t("seeAll")}</Text>
          <Icon name="chevronRight" size={14} strokeWidth={2.6} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mt-3" contentContainerClassName="gap-3 px-5 pb-1">
        {section.items.map((item) => (
          <PlaceCard key={item.place.id} place={item.place} placeFit={showFit ? item.placeFit : null} onPress={() => onOpenPlace(item.place.id)} />
        ))}
      </ScrollView>
    </View>
  );
}

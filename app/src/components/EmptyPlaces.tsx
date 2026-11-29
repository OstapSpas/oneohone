import { Pressable, Text, View } from "react-native";

import { useT } from "@/i18n/useT";

export function EmptyPlaces({ onClear }: { onClear: () => void }) {
  const t = useT();
  return (
    <View className="mt-[22px] items-center gap-1.5 py-6">
      <Text className="font-inter-bold text-[16px] text-ink">{t("nothingFits")}</Text>
      <Pressable onPress={onClear} accessibilityRole="button" className="px-3 py-1.5 active:opacity-60">
        <Text className="font-inter-bold text-[14px] text-blue">{t("clearFilters")}</Text>
      </Pressable>
    </View>
  );
}

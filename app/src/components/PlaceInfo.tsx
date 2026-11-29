import { Text, View } from "react-native";

import { openUntilText, type PlaceItem } from "@/places";
import { useT } from "@/i18n/useT";

interface PlaceInfoProps {
  place: Pick<PlaceItem, "note" | "hours" | "stepFree">;
  wrap?: boolean;
}

export function PlaceInfo({ place, wrap }: PlaceInfoProps) {
  const t = useT();
  const mainText = place.note ?? openUntilText(place.hours, t);
  if (wrap) {
    if (!mainText && !place.stepFree) return null;
    return (
      <View className="mt-0.5 flex-row flex-wrap items-baseline gap-x-1">
        {mainText ? (
          <Text className="max-w-full font-mono text-[10px] uppercase tracking-[0.6px] text-muted" numberOfLines={1}>
            {mainText}
          </Text>
        ) : null}
        {place.stepFree ? (
          <Text className="font-mono text-[10px] uppercase tracking-[0.6px] text-purple">{t("filterStepFree")}</Text>
        ) : null}
      </View>
    );
  }
  const showDot = Boolean(mainText) && place.stepFree;
  return (
    <Text className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.6px] text-muted" numberOfLines={1}>
      {mainText}
      {showDot ? " · " : null}
      {place.stepFree ? <Text className="text-purple">{t("filterStepFree")}</Text> : null}
    </Text>
  );
}

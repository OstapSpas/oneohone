import { Text } from "react-native";

import { openUntilText, type PlaceItem } from "@/places";
import { useT } from "@/i18n/useT";

interface PlaceInfoProps {
  place: PlaceItem;
}

export function PlaceInfo({ place }: PlaceInfoProps) {
  const t = useT();
  const mainText = place.note ?? openUntilText(place.hours, t);
  const showDot = Boolean(mainText) && place.stepFree;
  return (
    <Text className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.6px] text-muted" numberOfLines={1}>
      {mainText}
      {showDot ? " · " : null}
      {place.stepFree ? <Text className="text-purple">{t("filterStepFree")}</Text> : null}
    </Text>
  );
}

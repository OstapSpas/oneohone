import { Text } from "react-native";

import { openUntilText, type PlaceItem } from "@/places";

interface PlaceInfoProps {
  place: PlaceItem;
}

export function PlaceInfo({ place }: PlaceInfoProps) {
  const mainText = place.note ?? openUntilText(place.hours);
  const showDot = Boolean(mainText) && place.stepFree;
  return (
    <Text className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.6px] text-muted" numberOfLines={1}>
      {mainText}
      {showDot ? " · " : null}
      {place.stepFree ? <Text className="text-purple">Step-free</Text> : null}
    </Text>
  );
}

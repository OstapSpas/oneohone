import { Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { CATEGORY_LOOKS, CategoryIcon } from "@/components/CategoryIcon";
import { PlaceInfo } from "@/components/PlaceInfo";
import { PlacePhoto } from "@/components/PlacePhoto";
import { PressScale } from "@/components/PressScale";
import type { PlaceFit } from "@/placeFit";
import type { PlaceItem, PlaceKind } from "@/places";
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
  place: Omit<PlaceItem, "kind"> & { kind: PlaceKind | null };
  compactWidth?: number;
  grid?: boolean;
  locationLabel?: string;
  placeFit: PlaceFit | null;
  onPress: () => void;
}

export function PlaceCard({ place, placeFit, onPress, compactWidth, grid = false, locationLabel }: PlaceCardProps) {
  const kind = place.kind;
  const background = kind ? CATEGORY_LOOKS[kind].bgClass : "bg-field";
  const imageSize = grid ? "aspect-[7/4]" : compactWidth === undefined ? "h-[112px]" : "h-[76px]";
  const knowsWalk = place.walkMinutes > 0;
  const label = [place.name, locationLabel, knowsWalk ? `${place.walkMinutes} min` : null].filter(Boolean).join(", ");
  return (
    <PressScale scale={0.98} onPress={onPress} className={grid ? "w-full" : compactWidth === undefined ? "w-[196px]" : ""} style={compactWidth === undefined ? undefined : { width: compactWidth }} accessibilityLabel={label}>
      <View
        className={`items-center justify-center overflow-hidden rounded-[20px] ${background} ${imageSize}`}
      >
        {kind ? (
          <>
            <View className="absolute -bottom-5 -right-4 opacity-15">
              <CategoryIcon kind={kind} size={100} />
            </View>
            <CategoryIcon kind={kind} size={compactWidth === undefined ? 40 : 32} />
          </>
        ) : <Icon name="map" color="muted" size={32} />}
        <PlacePhoto uri={place.imageUrl} credit={place.imageCredit} />
        {placeFit ? <FitBadge placeFit={placeFit} /> : null}
        {knowsWalk ? (
          <View className="absolute bottom-2.5 right-2.5 rounded-[9px] bg-ink px-2 py-1">
            <Text className={`${BADGE_TEXT_CLASS} text-white`}>{`${place.walkMinutes} min`}</Text>
          </View>
        ) : null}
      </View>
      <Text className="mt-2 font-inter-bold text-[15px] text-ink" numberOfLines={grid ? 2 : 1}>
        {place.name}
      </Text>
      <PlaceInfo place={place} wrap={grid} />
      {locationLabel ? (
        <Text className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.6px] text-muted">{locationLabel}</Text>
      ) : null}
    </PressScale>
  );
}

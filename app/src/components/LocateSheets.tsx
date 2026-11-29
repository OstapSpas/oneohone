import { Pressable, Text, View } from "react-native";

import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { SheetPanel } from "@/components/SheetPanel";
import type { MapSpot, MapSpotKind } from "@/types";
import type { TextKey } from "@/i18n/translate";
import { useT } from "@/i18n/useT";

const KIND_LABELS: Record<MapSpotKind, TextKey> = {
  gate: "gate",
  place: "kindPlace",
  landmark: "kindLandmark",
};

interface TextButtonProps {
  title: string;
  onPress: () => void;
}

function TextButton({ title, onPress }: TextButtonProps) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="items-center rounded-[14px] py-3 active:bg-field">
      <Text className="font-inter-semibold text-[15px] text-blue">{title}</Text>
    </Pressable>
  );
}

interface SheetTitleProps {
  label: string;
  title: string;
  text?: string;
}

function SheetTitle({ label, title, text }: SheetTitleProps) {
  return (
    <View className="mb-3 gap-1.5">
      <MonoLabel className="mt-1.5">{label}</MonoLabel>
      <Text className="font-inter-extrabold text-[22px] tracking-[-0.4px] text-ink">{title}</Text>
      {text ? <Text className="font-inter text-[14px] leading-5 text-text2">{text}</Text> : null}
    </View>
  );
}

interface WhereAreYouSheetProps {
  lastMinutesAgo: number | null;
  onPhoto: () => void;
  onTapMap: () => void;
  onUseLast: () => void;
  onClose: () => void;
}

export function WhereAreYouSheet({ lastMinutesAgo, onPhoto, onTapMap, onUseLast, onClose }: WhereAreYouSheetProps) {
  const t = useT();
  return (
    <SheetPanel onSwipeDown={onClose}>
      <SheetTitle label={t("routeStart")} title={t("whereAreYou")} text={t("whereAreYouHint")} />
      <Button variant="blue" title={t("takeSignPhoto")} icon="camera" width="full" onPress={onPhoto} />
      <View className="mt-2">
        <TextButton title={t("tapMapInstead")} onPress={onTapMap} />
        {lastMinutesAgo !== null ? <TextButton title={t("useLastPosition", { minutes: lastMinutesAgo })} onPress={onUseLast} /> : null}
      </View>
    </SheetPanel>
  );
}

interface NearSheetProps {
  name: string;
  onYes: () => void;
  onRetake: () => void;
  onPickOnMap: () => void;
  onClose: () => void;
}

export function NearSheet({ name, onYes, onRetake, onPickOnMap, onClose }: NearSheetProps) {
  const t = useT();
  return (
    <SheetPanel onSwipeDown={onClose}>
      <SheetTitle label={t("checkPosition")} title={t("areYouNear", { name })} />
      <Button variant="blue" title={t("yes")} icon="check" width="full" onPress={onYes} />
      <View className="mt-2 flex-row">
        <View className="flex-1">
          <TextButton title={t("retake")} onPress={onRetake} />
        </View>
        <View className="flex-1">
          <TextButton title={t("pickOnMap")} onPress={onPickOnMap} />
        </View>
      </View>
    </SheetPanel>
  );
}

interface CandidatesSheetProps {
  candidates: MapSpot[];
  onPick: (spot: MapSpot) => void;
  onClose: () => void;
}

export function CandidatesSheet({ candidates, onPick, onClose }: CandidatesSheetProps) {
  const t = useT();
  return (
    <SheetPanel onSwipeDown={onClose}>
      <SheetTitle label={t("sameSign")} title={t("whichOne")} text={t("highlightedOnMap")} />
      <View className="overflow-hidden rounded-[18px] border border-line bg-card">
        {candidates.map((spot, index) => (
          <Pressable
            key={spot.node_id}
            onPress={() => onPick(spot)}
            className={`flex-row items-center gap-3 px-4 py-3 active:bg-field ${index > 0 ? "border-t border-line" : ""}`}
          >
            <Icon name="pin" color="blue" size={18} />
            <View className="flex-1">
              <Text className="font-inter-semibold text-[16px] text-ink">{spot.name}</Text>
              <MonoLabel sizeClass="text-[10px] tracking-[1px]">{`${t(KIND_LABELS[spot.kind])} · ${t("levelValue", { floor: spot.floor })}`}</MonoLabel>
            </View>
            <Icon name="chevronRight" color="muted" size={16} />
          </Pressable>
        ))}
      </View>
    </SheetPanel>
  );
}

interface NoSignSheetProps {
  readText: string;
  onRetake: () => void;
  onTapMap: () => void;
  onClose: () => void;
}

export function NoSignSheet({ readText, onRetake, onTapMap, onClose }: NoSignSheetProps) {
  const t = useT();
  const text = readText ? t("iRead", { text: readText }) : t("couldNotReadText");
  return (
    <SheetPanel onSwipeDown={onClose}>
      <SheetTitle label={t("photoChecked")} title={t("couldNotReadSign")} text={text} />
      <Button variant="blue" title={t("retake")} icon="camera" width="full" onPress={onRetake} />
      <View className="mt-2">
        <TextButton title={t("tapTheMap")} onPress={onTapMap} />
      </View>
    </SheetPanel>
  );
}

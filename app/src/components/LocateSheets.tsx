import { Pressable, Text, View } from "react-native";

import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { SheetPanel } from "@/components/SheetPanel";
import type { MapSpot, MapSpotKind } from "@/types";

const KIND_LABELS: Record<MapSpotKind, string> = {
  gate: "Gate",
  place: "Place",
  landmark: "Landmark",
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
  return (
    <SheetPanel onSwipeDown={onClose}>
      <SheetTitle label="Start of the route" title="Where are you?" text="A photo of the nearest sign tells me exactly where you stand." />
      <Button variant="blue" title="Take a photo of a sign" icon="camera" width="full" onPress={onPhoto} />
      <View className="mt-2">
        <TextButton title="Tap the map instead" onPress={onTapMap} />
        {lastMinutesAgo !== null ? <TextButton title={`Use last position (${lastMinutesAgo} min ago)`} onPress={onUseLast} /> : null}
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
  return (
    <SheetPanel onSwipeDown={onClose}>
      <SheetTitle label="Check your position" title={`Are you near ${name}?`} />
      <Button variant="blue" title="Yes" icon="check" width="full" onPress={onYes} />
      <View className="mt-2 flex-row">
        <View className="flex-1">
          <TextButton title="Retake" onPress={onRetake} />
        </View>
        <View className="flex-1">
          <TextButton title="Pick on map" onPress={onPickOnMap} />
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
  return (
    <SheetPanel onSwipeDown={onClose}>
      <SheetTitle label="Same sign in several places" title="Which one?" text="They are highlighted on the map." />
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
              <MonoLabel sizeClass="text-[10px] tracking-[1px]">{`${KIND_LABELS[spot.kind]} · Level ${spot.floor}`}</MonoLabel>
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
  const text = readText ? `I read: "${readText}"` : "I couldn't read any text on the photo.";
  return (
    <SheetPanel onSwipeDown={onClose}>
      <SheetTitle label="Photo checked" title="Couldn't read a sign" text={text} />
      <Button variant="blue" title="Retake" icon="camera" width="full" onPress={onRetake} />
      <View className="mt-2">
        <TextButton title="Tap the map" onPress={onTapMap} />
      </View>
    </SheetPanel>
  );
}

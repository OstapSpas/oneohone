import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Overlay } from "@/components/Overlay";
import { SheetPanel } from "@/components/SheetPanel";
import type { TextKey } from "@/i18n/translate";
import { useT } from "@/i18n/useT";
import { askLocationAgain, isLocationAllowed } from "@/location";
import { LANGUAGES, useStore, type Lang } from "@/store";
import type { Need } from "@/types";

const NEED_OPTIONS: { value: Need; label: TextKey }[] = [
  { value: "wheelchair", label: "needWheelchair" },
  { value: "kids", label: "needKids" },
  { value: "pet", label: "needPet" },
  { value: "luggage", label: "needLuggage" },
];

const BUTTON_SIZE = 40;

interface LanguageChipProps {
  lang: Lang;
  selected: boolean;
  onPress: () => void;
}

function LanguageChip({ lang, selected, onPress }: LanguageChipProps) {
  const boxClass = selected ? "bg-blue border-blue" : "bg-card border-line";
  const textClass = selected ? "text-white" : "text-ink";
  return (
    <Pressable onPress={onPress} className={`h-12 flex-1 items-center justify-center rounded-2xl border ${boxClass}`}>
      <Text className={`font-mono text-[13px] tracking-[1px] ${textClass}`}>{lang.toUpperCase()}</Text>
    </Pressable>
  );
}

interface NeedChipProps {
  label: string;
  checked: boolean;
  onPress: () => void;
}

function NeedChip({ label, checked, onPress }: NeedChipProps) {
  const boxClass = checked ? "border-blue bg-blue-soft" : "border-line bg-card";
  const textClass = checked ? "text-blue" : "text-ink";
  return (
    <Pressable onPress={onPress} className={`h-12 flex-1 flex-row items-center gap-2 rounded-2xl border px-3 ${boxClass}`}>
      <View className={`h-5 w-5 items-center justify-center rounded-md ${checked ? "bg-blue" : "border-2 border-handle bg-card"}`}>
        {checked ? <Icon name="check" color="white" size={12} strokeWidth={3} /> : null}
      </View>
      <Text className={`font-inter-semibold text-[14px] ${textClass}`}>{label}</Text>
    </Pressable>
  );
}

interface LocationRowProps {
  allowed: boolean;
  onAllow: () => void;
}

function LocationRow({ allowed, onAllow }: LocationRowProps) {
  const t = useT();
  const statusClass = allowed ? "text-green-dark" : "text-muted";
  return (
    <View className="h-14 flex-row items-center gap-3 rounded-2xl border border-line bg-card px-3">
      <Icon name="pin" color={allowed ? "green-dark" : "faded"} size={18} />
      <Text className={`flex-1 font-inter-semibold text-[14px] ${statusClass}`}>
        {allowed ? t("locationOn") : t("locationOff")}
      </Text>
      {allowed ? null : (
        <Pressable onPress={onAllow} accessibilityRole="button" className="h-9 items-center justify-center rounded-xl bg-blue px-4 active:bg-blue-dark">
          <Text className="font-inter-bold text-[14px] text-white">{t("allowLocation")}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function SettingsButton() {
  const t = useT();
  const lang = useStore((state) => state.lang);
  const setLang = useStore((state) => state.setLang);
  const needs = useStore((state) => state.needs);
  const toggleNeed = useStore((state) => state.toggleNeed);
  const detectAirport = useStore((state) => state.detectAirport);
  const [open, setOpen] = useState(false);
  const [locationAllowed, setLocationAllowed] = useState(false);

  useEffect(() => {
    if (open) {
      isLocationAllowed().then(setLocationAllowed);
    }
  }, [open]);

  async function handleAllowLocation() {
    const granted = await askLocationAgain();
    setLocationAllowed(granted);
    if (granted) {
      detectAirport();
    }
  }

  const firstRow = NEED_OPTIONS.slice(0, 2);
  const secondRow = NEED_OPTIONS.slice(2, 4);

  return (
    <>
      <Button
        variant="white"
        width={BUTTON_SIZE}
        height={BUTTON_SIZE}
        radius={BUTTON_SIZE / 2}
        oneLayer
        onPress={() => setOpen(true)}
        accessibilityLabel={t("settings")}
      >
        <View className="flex-1 items-center justify-center">
          <Icon name="gear" color="ink" size={20} />
          <View className="absolute -bottom-1 -right-1.5 rounded-md border border-line bg-card px-1">
            <Text className="font-mono text-[8px] tracking-[0.5px] text-ink">{lang.toUpperCase()}</Text>
          </View>
        </View>
      </Button>

      <Overlay visible={open} onClose={() => setOpen(false)}>
        <SheetPanel onSwipeDown={() => setOpen(false)}>
          <Text className="mt-1.5 font-inter-extrabold text-[22px] tracking-[-0.4px] text-ink">{t("settings")}</Text>
          <MonoLabel className="mt-5">{t("languageLabel")}</MonoLabel>
          <View className="mt-3 flex-row gap-2">
            {LANGUAGES.map((item) => (
              <LanguageChip key={item} lang={item} selected={item === lang} onPress={() => setLang(item)} />
            ))}
          </View>
          <MonoLabel className="mt-6">{t("specialNeeds")}</MonoLabel>
          <View className="mt-3 gap-2">
            <View className="flex-row gap-2">
              {firstRow.map((option) => (
                <NeedChip key={option.value} label={t(option.label)} checked={needs.includes(option.value)} onPress={() => toggleNeed(option.value)} />
              ))}
            </View>
            <View className="flex-row gap-2">
              {secondRow.map((option) => (
                <NeedChip key={option.value} label={t(option.label)} checked={needs.includes(option.value)} onPress={() => toggleNeed(option.value)} />
              ))}
            </View>
          </View>
          <Text className="mt-3 font-inter text-[13px] text-muted">{t("needsHint")}</Text>
          <MonoLabel className="mt-6">{t("locationLabel")}</MonoLabel>
          <View className="mt-3">
            <LocationRow allowed={locationAllowed} onAllow={handleAllowLocation} />
          </View>
          <Pressable onPress={() => setOpen(false)} className="mt-4 h-11 items-center justify-center rounded-2xl active:bg-field">
            <Text className="font-inter-semibold text-[15px] text-ink">{t("done")}</Text>
          </Pressable>
        </SheetPanel>
      </Overlay>
    </>
  );
}

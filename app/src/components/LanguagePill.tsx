import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Overlay } from "@/components/Overlay";
import { SheetPanel } from "@/components/SheetPanel";
import type { TextKey } from "@/i18n/translate";
import { useT } from "@/i18n/useT";
import { LANGUAGES, useStore, type Lang } from "@/store";
import type { Need } from "@/types";

const NEED_OPTIONS: { value: Need; label: TextKey }[] = [
  { value: "wheelchair", label: "needWheelchair" },
  { value: "kids", label: "needKids" },
  { value: "pet", label: "needPet" },
  { value: "luggage", label: "needLuggage" },
];

const PILL_WIDTH = 64;
export const TAB_PILL_HEIGHT = 34;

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

interface LanguagePillProps {
  height?: number;
}

export function LanguagePill({ height = 32 }: LanguagePillProps) {
  const t = useT();
  const lang = useStore((state) => state.lang);
  const setLang = useStore((state) => state.setLang);
  const needs = useStore((state) => state.needs);
  const toggleNeed = useStore((state) => state.toggleNeed);
  const [open, setOpen] = useState(false);

  const firstRow = NEED_OPTIONS.slice(0, 2);
  const secondRow = NEED_OPTIONS.slice(2, 4);

  return (
    <>
      <Button
        variant="white"
        width={PILL_WIDTH}
        height={height}
        radius={height / 2}
        oneLayer
        onPress={() => setOpen(true)}
        accessibilityLabel={t("languageAndNeeds")}
      >
        <View className="flex-1 items-center justify-center">
          <Text className="font-mono text-[12px] tracking-[1px] text-ink">{`${lang.toUpperCase()} ▾`}</Text>
        </View>
      </Button>

      <Overlay visible={open} onClose={() => setOpen(false)}>
        <SheetPanel onSwipeDown={() => setOpen(false)}>
          <MonoLabel className="mt-2">{t("languageLabel")}</MonoLabel>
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
          <Pressable onPress={() => setOpen(false)} className="mt-4 h-11 items-center justify-center rounded-2xl active:bg-field">
            <Text className="font-inter-semibold text-[15px] text-ink">{t("done")}</Text>
          </Pressable>
        </SheetPanel>
      </Overlay>
    </>
  );
}

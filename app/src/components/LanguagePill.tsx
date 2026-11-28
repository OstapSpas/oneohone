import { Pressable, Text } from "react-native";

import { LANGUAGES, useStore } from "@/store";

export function LanguagePill() {
  const lang = useStore((state) => state.lang);
  const setLang = useStore((state) => state.setLang);

  function showNextLanguage() {
    const index = LANGUAGES.indexOf(lang);
    const nextIndex = (index + 1) % LANGUAGES.length;
    setLang(LANGUAGES[nextIndex]);
  }

  return (
    <Pressable onPress={showNextLanguage} className="h-10 items-center justify-center rounded-full border border-border bg-bg px-4">
      <Text className="text-base font-semibold text-ink">{lang.toUpperCase()}</Text>
    </Pressable>
  );
}

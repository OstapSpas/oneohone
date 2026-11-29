import * as WebBrowser from "expo-web-browser";
import { Pressable, Text } from "react-native";

import type { Source } from "@/types";

interface SourceChipProps {
  source: Source;
}

export function SourceChip({ source }: SourceChipProps) {
  function openSource() {
    if (source.url) {
      WebBrowser.openBrowserAsync(source.url);
    }
  }

  const label = source.url ? `${source.title} ↗` : source.title;

  return (
    <Pressable onPress={openSource} className="self-start rounded-lg bg-bg px-2 py-1 active:opacity-70">
      <Text className="font-mono text-[10px] uppercase tracking-[0.8px] text-text2">{label}</Text>
    </Pressable>
  );
}

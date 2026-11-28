import * as WebBrowser from "expo-web-browser";
import { Pressable, Text } from "react-native";

import { Icon } from "@/components/Icon";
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

  return (
    <Pressable onPress={openSource} className="flex-row items-center gap-1 self-start rounded-full bg-surface px-3 py-1.5">
      <Text className="text-sm font-semibold text-ink">{source.title}</Text>
      {source.url ? <Icon name="external" color="ink" size={12} /> : null}
    </Pressable>
  );
}

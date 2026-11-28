import { View } from "react-native";

import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { minutesAgo } from "@/format";

interface SourceLineProps {
  source: string;
  updatedAt: string;
  suffix?: string;
  detail?: string;
}

export function SourceLine({ source, updatedAt, suffix, detail }: SourceLineProps) {
  const parts = ["Source", source, detail ?? `updated ${minutesAgo(updatedAt)}`];
  if (suffix) {
    parts.push(suffix);
  }
  return (
    <View className="mt-2.5 flex-row items-center gap-1.5 pl-1">
      <Icon name="refresh" color="muted" size={13} strokeWidth={2.2} />
      <MonoLabel sizeClass="text-[10.5px] tracking-[1px]">{parts.join(" · ")}</MonoLabel>
    </View>
  );
}

import { Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { minutesAgo } from "@/format";

interface SourceLineProps {
  source: string;
  updatedAt: string;
}

export function SourceLine({ source, updatedAt }: SourceLineProps) {
  return (
    <View className="flex-row items-center gap-2">
      <Icon name="link" color="muted" size={16} />
      <Text className="text-sm text-muted">
        Source: {source} · updated {minutesAgo(updatedAt)}
      </Text>
    </View>
  );
}

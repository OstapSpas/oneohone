import { Text, View } from "react-native";

import { Badge } from "@/components/Badge";

interface ZoneNoteProps {
  schengen: boolean;
}

export function ZoneNote({ schengen }: ZoneNoteProps) {
  const label = schengen ? "SCHENGEN" : "NON-SCHENGEN";
  const text = schengen
    ? "No passport control needed. After security, turn left to Pier A."
    : "Passport control needed. After security, turn right to Pier B.";

  return (
    <View className="flex-row gap-4 rounded-card bg-card p-5">
      <Badge label={label} tone="primary" />
      <Text className="flex-1 text-base text-ink">{text}</Text>
    </View>
  );
}

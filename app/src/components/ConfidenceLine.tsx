import { Text, View } from "react-native";

import type { Confidence } from "@/types";

interface ConfidenceInfo {
  text: string;
  dotClass: string;
  textClass: string;
}

const CONFIDENCE: Record<Confidence, ConfidenceInfo> = {
  high: { text: "High confidence · direct source", dotClass: "bg-green", textClass: "text-green-dark" },
  medium: { text: "Medium confidence · data may be outdated", dotClass: "bg-orange", textClass: "text-orange" },
  low: { text: "Low confidence · please double-check", dotClass: "bg-red", textClass: "text-red" },
};

interface ConfidenceLineProps {
  confidence: Confidence;
  text?: string;
}

export function ConfidenceLine({ confidence, text }: ConfidenceLineProps) {
  const info = CONFIDENCE[confidence];
  return (
    <View className="flex-row items-center gap-2">
      <View className={`h-3 w-3 rounded-full ${info.dotClass}`} />
      <Text className={`flex-1 text-sm font-semibold ${info.textClass}`}>{text ?? info.text}</Text>
    </View>
  );
}

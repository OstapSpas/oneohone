import { Text, View } from "react-native";

import type { Confidence } from "@/types";

interface ConfidenceInfo {
  text: string;
  dotClass: string;
  textClass: string;
}

const CONFIDENCE: Record<Confidence, ConfidenceInfo> = {
  high: { text: "High confidence", dotClass: "bg-green", textClass: "text-green-dark" },
  medium: { text: "Medium · data may be outdated", dotClass: "bg-orange", textClass: "text-orange-dark" },
  low: { text: "Low · please double-check", dotClass: "bg-red", textClass: "text-red-text" },
};

interface ConfidenceLineProps {
  confidence: Confidence;
  text?: string;
}

export function ConfidenceLine({ confidence, text }: ConfidenceLineProps) {
  const info = CONFIDENCE[confidence];
  return (
    <View className="flex-row items-center gap-[5px] self-start">
      <View className={`h-[7px] w-[7px] rounded-full ${info.dotClass}`} />
      <Text className={`font-mono text-[10px] uppercase tracking-[0.8px] ${info.textClass}`}>{text ?? info.text}</Text>
    </View>
  );
}

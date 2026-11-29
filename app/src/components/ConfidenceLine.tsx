import { Text, View } from "react-native";

import type { Confidence } from "@/types";
import type { TextKey } from "@/i18n/translate";
import { useT } from "@/i18n/useT";

interface ConfidenceInfo {
  text: TextKey;
  dotClass: string;
  textClass: string;
}

const CONFIDENCE: Record<Confidence, ConfidenceInfo> = {
  high: { text: "confidenceHigh", dotClass: "bg-green", textClass: "text-green-dark" },
  medium: { text: "confidenceMedium", dotClass: "bg-orange", textClass: "text-orange-dark" },
  low: { text: "confidenceLow", dotClass: "bg-red", textClass: "text-red-text" },
};

interface ConfidenceLineProps {
  confidence: Confidence;
  text?: string;
}

export function ConfidenceLine({ confidence, text }: ConfidenceLineProps) {
  const t = useT();
  const info = CONFIDENCE[confidence];
  return (
    <View className="flex-row items-center gap-[5px] self-start">
      <View className={`h-[7px] w-[7px] rounded-full ${info.dotClass}`} />
      <Text className={`font-mono text-[10px] uppercase tracking-[0.8px] ${info.textClass}`}>{text ?? t(info.text)}</Text>
    </View>
  );
}

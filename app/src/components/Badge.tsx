import { Text, View } from "react-native";

export type BadgeTone = "success" | "danger" | "warning" | "primary" | "neutral";

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  withDot?: boolean;
}

const BOX_CLASSES: Record<BadgeTone, string> = {
  success: "bg-green-soft",
  danger: "bg-red-soft",
  warning: "bg-orange-soft",
  primary: "bg-blue-soft",
  neutral: "bg-bg",
};

const TEXT_CLASSES: Record<BadgeTone, string> = {
  success: "text-green-dark",
  danger: "text-red",
  warning: "text-orange",
  primary: "text-blue",
  neutral: "text-muted",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  success: "bg-green",
  danger: "bg-red",
  warning: "bg-orange",
  primary: "bg-blue",
  neutral: "bg-muted",
};

export function Badge({ label, tone = "neutral", withDot = false }: BadgeProps) {
  return (
    <View className={`flex-row items-center gap-2 self-start rounded-full px-3 py-1 ${BOX_CLASSES[tone]}`}>
      {withDot ? <View className={`h-2 w-2 rounded-full ${DOT_CLASSES[tone]}`} /> : null}
      <Text className={`text-sm font-semibold ${TEXT_CLASSES[tone]}`}>{label}</Text>
    </View>
  );
}

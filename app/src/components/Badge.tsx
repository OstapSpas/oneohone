import { Text, View } from "react-native";

export type BadgeTone = "success" | "danger" | "warning" | "primary" | "neutral";

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  withDot?: boolean;
}

const BOX_CLASSES: Record<BadgeTone, string> = {
  success: "bg-success-soft",
  danger: "bg-danger-soft",
  warning: "bg-warning-soft",
  primary: "bg-primary-soft",
  neutral: "bg-surface",
};

const TEXT_CLASSES: Record<BadgeTone, string> = {
  success: "text-success-text",
  danger: "text-danger",
  warning: "text-warning",
  primary: "text-primary",
  neutral: "text-muted",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  success: "bg-success",
  danger: "bg-danger",
  warning: "bg-warning",
  primary: "bg-primary",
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

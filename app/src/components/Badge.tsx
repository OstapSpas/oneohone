import { Text, View } from "react-native";

import { Ping } from "@/components/Ping";
import type { FlightState } from "@/store";

interface BadgeStyle {
  label: string;
  boxClass: string;
  textClass: string;
  dotClass: string;
}

const BADGE_STYLES: Record<FlightState, BadgeStyle> = {
  on_time: { label: "ON TIME", boxClass: "bg-green-soft", textClass: "text-green-dark", dotClass: "bg-green" },
  delayed: { label: "DELAYED", boxClass: "bg-orange-soft", textClass: "text-orange-dark", dotClass: "bg-orange" },
  cancelled: { label: "CANCELLED", boxClass: "bg-red-soft", textClass: "text-red-text", dotClass: "bg-red" },
};

interface BadgeProps {
  status: FlightState;
}

export function Badge({ status }: BadgeProps) {
  const style = BADGE_STYLES[status];
  return (
    <View className={`h-[30px] flex-row items-center gap-[7px] rounded-full px-3 ${style.boxClass}`}>
      <View className="h-2 w-2">
        <Ping className={`rounded-full ${style.dotClass}`} duration={1700} />
        <View className={`h-2 w-2 rounded-full ${style.dotClass}`} />
      </View>
      <Text className={`font-mono text-[11px] tracking-[1px] ${style.textClass}`}>{style.label}</Text>
    </View>
  );
}

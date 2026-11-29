import { Text, View } from "react-native";

import { Ping } from "@/components/Ping";
import type { FlightState } from "@/flightState";
import type { TextKey } from "@/i18n/translate";
import { useT } from "@/i18n/useT";

interface BadgeStyle {
  label: TextKey;
  boxClass: string;
  textClass: string;
  dotClass: string;
  pulse: boolean;
}

const BADGE_STYLES: Record<FlightState, BadgeStyle> = {
  on_time: { label: "badgeOnTime", boxClass: "bg-green-soft", textClass: "text-green-dark", dotClass: "bg-green", pulse: true },
  delayed: { label: "badgeDelayed", boxClass: "bg-orange-soft", textClass: "text-orange-dark", dotClass: "bg-orange", pulse: true },
  cancelled: { label: "badgeCancelled", boxClass: "bg-red-soft", textClass: "text-red-text", dotClass: "bg-red", pulse: true },
  missed: { label: "badgeDeparted", boxClass: "bg-stone", textClass: "text-text2", dotClass: "bg-muted", pulse: false },
};

interface BadgeProps {
  status: FlightState;
}

export function Badge({ status }: BadgeProps) {
  const t = useT();
  const style = BADGE_STYLES[status];
  return (
    <View className={`h-[30px] flex-row items-center gap-[7px] rounded-full px-3 ${style.boxClass}`}>
      <View className="h-2 w-2">
        {style.pulse ? <Ping className={`rounded-full ${style.dotClass}`} duration={1700} /> : null}
        <View className={`h-2 w-2 rounded-full ${style.dotClass}`} />
      </View>
      <Text className={`font-mono text-[11px] tracking-[1px] ${style.textClass}`}>{t(style.label)}</Text>
    </View>
  );
}

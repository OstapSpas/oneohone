import { Pressable, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { useT, type TFunction } from "@/i18n/useT";

const ROW_TEXT_CLASS = "font-mono text-[11px] uppercase tracking-[1px]";

interface RouteRowProps {
  gate: string;
  minutes: number | null;
  viaLift: boolean;
  onPress: () => void;
}

function routeText(gate: string, minutes: number | null, viaLift: boolean, t: TFunction): string {
  const base = minutes === null ? t("routeToPlace", { name: gate }) : t("minutesToGate", { minutes, gate });
  if (viaLift) {
    return t("viaLift", { text: base });
  }
  return base;
}

export function RouteRow({ gate, minutes, viaLift, onPress }: RouteRowProps) {
  const t = useT();
  const text = routeText(gate, minutes, viaLift, t);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("textOpenMap", { text })}
      className="h-10 flex-row items-center justify-between rounded-[14px] bg-ink px-3 active:opacity-90"
    >
      <View className="flex-row items-center gap-2">
        <View className="h-2 w-2 rounded-full bg-gate" />
        <Text className={`${ROW_TEXT_CLASS} text-white`}>{text}</Text>
      </View>
      <View className="flex-row items-center gap-1">
        <Text className={`${ROW_TEXT_CLASS} text-blue-light`}>{t("tabMap")}</Text>
        <Icon name="chevronRight" color="blue-light" size={14} strokeWidth={2.6} />
      </View>
    </Pressable>
  );
}

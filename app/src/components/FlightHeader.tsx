import { Pressable, Text, View } from "react-native";

import { Badge } from "@/components/Badge";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import type { FlightState } from "@/flightState";
import { useT } from "@/i18n/useT";

interface FlightHeaderProps {
  label: string;
  title: string;
  status: FlightState;
  onClose?: () => void;
}

export function FlightHeader({ label, title, status, onClose }: FlightHeaderProps) {
  const t = useT();
  return (
    <View className="flex-row items-center">
      <View className="flex-1">
        <MonoLabel>{label}</MonoLabel>
        <Text className="mt-1 font-inter-extrabold text-[26px] tracking-[-0.6px] text-ink">{title}</Text>
      </View>
      <Badge status={status} />
      {onClose ? (
        <Pressable
          onPress={onClose}
          accessibilityLabel={t("removeFlight")}
          className="ml-2 h-8 w-8 items-center justify-center rounded-full border border-line bg-card active:bg-field"
        >
          <Icon name="close" color="muted" size={14} strokeWidth={2.8} />
        </Pressable>
      ) : null}
    </View>
  );
}

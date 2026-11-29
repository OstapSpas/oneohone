import { useEffect, useRef } from "react";
import { Animated, Pressable, Text, View } from "react-native";

import { EASE_BOUNCE, USE_NATIVE_DRIVER } from "@/animation";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/useT";

interface RemoveFlightPopupProps {
  flightText: string;
  onRemove: () => void;
  onKeep: () => void;
  onReportProblem: () => void;
}

export function RemoveFlightPopup({ flightText, onRemove, onKeep, onReportProblem }: RemoveFlightPopupProps) {
  const t = useT();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 280, easing: EASE_BOUNCE, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }, [progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] });

  return (
    <View className="flex-1 justify-center px-6" pointerEvents="box-none">
      <Animated.View
        accessibilityRole="alert"
        className="items-center rounded-[28px] bg-card px-5 pb-3.5 pt-6"
        style={{ opacity: progress, transform: [{ translateY }, { scale }] }}
      >
        <View className="h-14 w-14 items-center justify-center rounded-[18px] bg-red-soft">
          <Icon name="logout" color="red" size={26} strokeWidth={2.2} />
        </View>
        <Text className="mt-3.5 font-inter-extrabold text-[20px] tracking-[-0.4px] text-ink">{t("removeFlightTitle")}</Text>
        <Text className="mt-1.5 text-center font-inter text-[14px] leading-5 text-text2">
          {t("removeFlightText", { flight: flightText })}
        </Text>
        <View className="mt-5 w-full">
          <Button variant="red" title={t("removeFlightExit")} width="full" height={52} radius={16} fontSize={15} onPress={onRemove} />
        </View>
        <Pressable onPress={onKeep} className="mt-1.5 h-11 w-full items-center justify-center rounded-2xl active:bg-field">
          <Text className="font-inter-semibold text-[15px] text-ink">{t("keepFlight")}</Text>
        </Pressable>
        <Pressable onPress={onReportProblem} className="h-8 items-center justify-center px-2">
          <Text className="font-mono text-[10.5px] tracking-[1px] text-muted">{t("flightProblemLink")}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

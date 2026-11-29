import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { Animated, Text, View } from "react-native";

import { EASE_BOUNCE, USE_NATIVE_DRIVER } from "@/animation";
import { Button, type ButtonVariant } from "@/components/Button";
import { Icon, type IconName } from "@/components/Icon";

type BannerKind = "delayed" | "cancelled" | "missed";

const BANNER_VARIANTS: Record<BannerKind, ButtonVariant> = {
  delayed: "orange",
  cancelled: "red",
  missed: "dark",
};

const BANNER_ICONS: Record<BannerKind, IconName> = {
  delayed: "clock",
  cancelled: "warning",
  missed: "planeDeparture",
};

interface DisruptionBannerProps {
  kind: BannerKind;
  title: string;
  subtitle: string;
  onPress?: () => void;
}

function openDisruption() {
  router.push("/disruption");
}

function useDropAndNudge() {
  const drop = useRef(new Animated.Value(0)).current;
  const nudge = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(drop, { toValue: 1, duration: 600, easing: EASE_BOUNCE, useNativeDriver: USE_NATIVE_DRIVER }),
      Animated.delay(500),
      Animated.sequence([
        Animated.timing(nudge, { toValue: -4, duration: 100, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(nudge, { toValue: 4, duration: 100, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(nudge, { toValue: -2, duration: 100, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(nudge, { toValue: 2, duration: 100, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(nudge, { toValue: 0, duration: 100, useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    ]).start();
  }, [drop, nudge]);

  const translateY = drop.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] });
  return { opacity: drop, transform: [{ translateY }, { translateX: nudge }] };
}

export function DisruptionBanner({ kind, title, subtitle, onPress = openDisruption }: DisruptionBannerProps) {
  const animatedStyle = useDropAndNudge();

  return (
    <Animated.View style={animatedStyle}>
      <Button variant={BANNER_VARIANTS[kind]} width="full" radius={20} onPress={onPress} accessibilityLabel={title}>
        <View className="flex-row items-center gap-3 px-3.5 py-3">
          <View className="h-[38px] w-[38px] items-center justify-center rounded-xl bg-white/20">
            <Icon name={BANNER_ICONS[kind]} color="white" size={20} strokeWidth={2.2} />
          </View>
          <View className="flex-1">
            <Text className="font-inter-extrabold text-[16px] text-white">{title}</Text>
            <Text className="font-inter text-[13px] text-white/90">{subtitle}</Text>
          </View>
          <Icon name="chevronRight" color="white" size={20} strokeWidth={2.5} />
        </View>
      </Button>
    </Animated.View>
  );
}

import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";

import { EASE_BOUNCE, USE_NATIVE_DRIVER } from "@/animation";
import { Button } from "@/components/Button";
import { Icon, type IconColor, type IconName } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Overlay } from "@/components/Overlay";
import { Ping } from "@/components/Ping";
import { useT } from "@/i18n/useT";

function BobbingPin() {
  const bob = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(bob, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    );
    const timer = setTimeout(() => animation.start(), 800);
    return () => {
      clearTimeout(timer);
      animation.stop();
    };
  }, [bob]);

  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });

  return (
    <Animated.View className="h-[76px] w-[76px]" style={{ transform: [{ translateY }] }}>
      <View className="absolute inset-2">
        <Ping className="bg-blue-light" radius={22} maxScale={2.1} startOpacity={0.5} />
      </View>
      <View className="absolute inset-0 rounded-[24px] bg-blue-dark" style={{ transform: [{ translateY: 6 }] }} />
      <View className="absolute inset-0 items-center justify-center rounded-[24px] bg-blue">
        <Icon name="pin" color="white" size={36} />
      </View>
    </Animated.View>
  );
}

interface BenefitRowProps {
  icon: IconName;
  iconColor: IconColor;
  tileClass: string;
  text: string;
}

function BenefitRow({ icon, iconColor, tileClass, text }: BenefitRowProps) {
  return (
    <View className="flex-row items-center gap-2.5 rounded-[14px] bg-field px-3 py-2.5">
      <View className={`h-7 w-7 items-center justify-center rounded-[9px] ${tileClass}`}>
        <Icon name={icon} color={iconColor} size={15} strokeWidth={2.2} />
      </View>
      <Text className="flex-1 font-inter-semibold text-[13.5px] text-ink">{text}</Text>
    </View>
  );
}

interface LocationAskPopupProps {
  visible: boolean;
  onAllow: () => Promise<void>;
  onNotNow: () => void;
}

export function LocationAskPopup({ visible, onAllow, onNotNow }: LocationAskPopupProps) {
  const t = useT();
  const progress = useRef(new Animated.Value(0)).current;
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 550, delay: 150, easing: EASE_BOUNCE, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }, [visible, progress]);

  async function handleAllow() {
    setAsking(true);
    await onAllow();
    setAsking(false);
  }

  const translateY = progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [24, -3, 0] });
  const scale = progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.94, 1.01, 1] });

  return (
    <Overlay visible={visible} onClose={onNotNow} blur>
      <View className="flex-1 justify-center px-[22px]" pointerEvents="box-none">
        <Animated.View
          accessibilityRole="alert"
          accessibilityLabel={t("allowLocation")}
          className="items-center rounded-[30px] bg-card px-[22px] pb-[18px] pt-[30px]"
          style={{ opacity: progress, transform: [{ translateY }, { scale }] }}
        >
          <BobbingPin />

          <Text className="mt-6 text-center font-inter-extrabold text-[23px] leading-7 tracking-[-0.5px] text-ink">
            {t("locationAskTitle")}
          </Text>
          <Text className="mt-2 text-center font-inter text-[15px] leading-[22px] text-text2">{t("locationAskText")}</Text>

          <View className="mt-4 w-full gap-2">
            <BenefitRow icon="navigate" iconColor="blue" tileClass="bg-blue-soft" text={t("locationAskRoutes")} />
            <BenefitRow icon="clock" iconColor="green-dark" tileClass="bg-green-soft" text={t("locationAskLeave")} />
          </View>

          <View className="mt-5 w-full">
            <Button variant="blue" title={t("allowLocation")} width="full" height={54} fontSize={16} shine loading={asking} onPress={handleAllow} />
          </View>

          <Pressable onPress={onNotNow} accessibilityRole="button" className="mt-1.5 h-11 w-full items-center justify-center rounded-[14px] active:bg-bg">
            <Text className="font-inter-semibold text-[15px] text-ink">{t("notNow")}</Text>
          </Pressable>

          <View className="mt-1 flex-row items-center gap-1.5">
            <Icon name="lock" color="faded" size={11} strokeWidth={2.4} />
            <MonoLabel colorClass="text-faded" sizeClass="text-[10px] tracking-[1px]">{t("locationAskPrivacy")}</MonoLabel>
          </View>
        </Animated.View>
      </View>
    </Overlay>
  );
}

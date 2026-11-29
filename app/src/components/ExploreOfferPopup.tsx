import { useEffect, useRef } from "react";
import { Animated, Pressable, Text, View } from "react-native";

import { EASE_BOUNCE, USE_NATIVE_DRIVER } from "@/animation";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { Overlay } from "@/components/Overlay";
import { useT } from "@/i18n/useT";

interface ExploreOfferPopupProps {
  visible: boolean;
  city: string;
  onExplore: () => void;
  onNotNow: () => void;
}

export function ExploreOfferPopup({ visible, city, onExplore, onNotNow }: ExploreOfferPopupProps) {
  const t = useT();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 280, easing: EASE_BOUNCE, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }, [visible, progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] });

  return (
    <Overlay visible={visible} onClose={onNotNow} blur>
      <View className="flex-1 justify-center px-6" pointerEvents="box-none">
        <Animated.View
          accessibilityRole="alert"
          className="items-center rounded-[28px] bg-card px-5 pb-3.5 pt-6"
          style={{ opacity: progress, transform: [{ translateY }, { scale }] }}
        >
          <View className="h-14 w-14 items-center justify-center rounded-[18px] bg-blue-soft">
            <Icon name="compass" color="blue" size={26} />
          </View>
          <Text className="mt-3.5 text-center font-inter-extrabold text-[20px] tracking-[-0.4px] text-ink">
            {t("exploreOfferTitle", { city })}
          </Text>
          <Text className="mt-1.5 text-center font-inter text-[14px] leading-5 text-text2">{t("exploreSubtitle")}</Text>
          <View className="mt-5 w-full">
            <Button variant="blue" title={t("exploreOfferYes")} icon="compass" width="full" height={52} radius={16} fontSize={15} onPress={onExplore} />
          </View>
          <Pressable onPress={onNotNow} className="mt-1.5 h-11 w-full items-center justify-center rounded-2xl active:bg-field">
            <Text className="font-inter-semibold text-[15px] text-ink">{t("notNow")}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Overlay>
  );
}

import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { USE_NATIVE_DRIVER } from "@/animation";
import { Button } from "@/components/Button";
import { DashedLine } from "@/components/DashedLine";
import { ExploreAirportPill } from "@/components/ExploreAirportPill";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon, type IconColor, type IconName } from "@/components/Icon";
import { SettingsButton } from "@/components/SettingsButton";
import { MonoLabel } from "@/components/MonoLabel";
import { PressScale } from "@/components/PressScale";
import { useStore, type ExploreAirport } from "@/store";
import { useT } from "@/i18n/useT";

function FloatingPlane() {
  const float = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(float, { toValue: 0, duration: 1500, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [float]);

  const translateY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  return (
    <Animated.View className="bg-bg px-0.5" style={{ transform: [{ translateY }, { rotate: "45deg" }] }}>
      <Icon name="plane" color="blue" size={22} strokeWidth={1} filled />
    </Animated.View>
  );
}

function TicketPlaceholder({ iata }: { iata: string }) {
  const t = useT();
  return (
    <View className="items-center rounded-card border-2 border-dashed border-dash px-[22px] pb-6 pt-7">
      <View className="w-full flex-row items-center gap-3">
        <Text className="font-inter-extrabold text-[38px] tracking-[-1.5px] text-ink">{iata}</Text>
        <View className="flex-1 justify-center">
          <DashedLine colorClass="bg-dash" />
          <View className="absolute left-0 right-0 items-center">
            <FloatingPlane />
          </View>
        </View>
        <Text className="font-inter-extrabold text-[38px] tracking-[-1.5px] text-dash">???</Text>
      </View>
      <Text className="mt-[18px] text-center font-inter text-[15px] leading-[22px] text-text2">{t("noFlightText")}</Text>
    </View>
  );
}

interface ShortcutCardProps {
  icon: IconName;
  iconColor: IconColor;
  tileClass: string;
  title: string;
  subtitle: string;
  onPress: () => void;
}

function ShortcutCard({ icon, iconColor, tileClass, title, subtitle, onPress }: ShortcutCardProps) {
  return (
    <View className="flex-1">
      <PressScale
        scale={0.98}
        onPress={onPress}
        accessibilityLabel={title}
        className="h-full rounded-[18px] border border-line bg-card p-2.5"
      >
        <View className={`mx-auto h-8 w-8 items-center justify-center rounded-[11px] ${tileClass}`}>
          <Icon name={icon} color={iconColor} size={17} />
        </View>
        <Text className="mt-2 text-center font-inter-bold text-[13px] leading-4 text-ink">{title}</Text>
        <Text className="mt-0.5 text-center font-inter text-[11px] leading-[14px] text-muted">{subtitle}</Text>
      </PressScale>
    </View>
  );
}

interface ExploreFlightViewProps {
  airport: ExploreAirport;
}

export function ExploreFlightView({ airport }: ExploreFlightViewProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const stopExplore = useStore((state) => state.stopExplore);

  function leaveExplore() {
    stopExplore();
    router.replace("/onboarding");
  }

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 24 }}
    >
      <FadeInUp index={0} className="flex-row items-center justify-between gap-2">
        <ExploreAirportPill label={`${airport.iata} · ${t("exploringShort")}`} />
        <View className="flex-row items-center gap-2">
          <SettingsButton />
          <Pressable
            onPress={leaveExplore}
            accessibilityRole="button"
            accessibilityLabel={t("stopExploring")}
            className="mb-1 h-8 w-8 items-center justify-center rounded-full border border-line bg-card active:bg-field"
          >
            <Icon name="close" color="muted" size={14} strokeWidth={2.8} />
          </Pressable>
        </View>
      </FadeInUp>

      <FadeInUp index={1} className="mt-[22px]">
        <MonoLabel>{t("myFlightPlain")}</MonoLabel>
        <Text className="mt-1 font-inter-extrabold text-[28px] tracking-[-0.6px] text-ink">{t("noFlightYet")}</Text>
      </FadeInUp>

      <FadeInUp index={2} className="mt-4">
        <TicketPlaceholder iata={airport.iata} />
      </FadeInUp>

      <FadeInUp index={3} className="mt-[22px]">
        <Button variant="ink" title={t("addYourFlight")} icon="plus" onPress={() => router.push("/onboarding")} />
      </FadeInUp>

      <FadeInUp index={4} className="mt-[18px]">
        <MonoLabel>{t("whileYoureHere")}</MonoLabel>
        <View className="mt-2.5 flex-row items-stretch justify-center gap-2">
          <ShortcutCard
            icon="map"
            iconColor="cat-lounge"
            tileClass="bg-cat-lounge-bg"
            title={t("airportMap")}
            subtitle={t("airportMapHint")}
            onPress={() => router.navigate("/map")}
          />
          <ShortcutCard
            icon="utensils"
            iconColor="cat-food"
            tileClass="bg-cat-food-bg"
            title={t("foodAndShops")}
            subtitle={t("foodAndShopsHint")}
            onPress={() => router.navigate("/next")}
          />
          <ShortcutCard
            icon="chat"
            iconColor="blue"
            tileClass="bg-blue-soft"
            title={t("askAirBuddy")}
            subtitle={t("askAirBuddyHint")}
            onPress={() => router.navigate("/assistant")}
          />
        </View>
      </FadeInUp>
    </ScrollView>
  );
}

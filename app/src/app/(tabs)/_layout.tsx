import { Redirect, Tabs } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";

import { ChatButton } from "@/components/ChatButton";
import { DepartedBanner } from "@/components/DepartedBanner";
import { DisruptionBanner } from "@/components/DisruptionBanner";
import { TabBar } from "@/components/TabBar";
import { useStore } from "@/store";

const REFRESH_EVERY_MS = 60000;

export default function TabsLayout() {
  const ticket = useStore((state) => state.ticket);
  const refreshFlight = useStore((state) => state.refreshFlight);

  useEffect(() => {
    refreshFlight();
    const timer = setInterval(refreshFlight, REFRESH_EVERY_MS);
    return () => clearInterval(timer);
  }, [refreshFlight]);

  if (!ticket) {
    return <Redirect href="/onboarding" />;
  }

  return (
    <View className="flex-1 bg-surface">
      <DepartedBanner />
      <DisruptionBanner />
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
        <Tabs.Screen name="flight" options={{ title: "Flight" }} />
        <Tabs.Screen name="next" options={{ title: "What's next?" }} />
        <Tabs.Screen name="map" options={{ title: "Map" }} />
      </Tabs>
      <ChatButton />
    </View>
  );
}

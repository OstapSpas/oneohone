import { Redirect, Tabs } from "expo-router";
import { useEffect } from "react";

import colors from "@/colors";
import { BoardedQuestionSheet } from "@/components/BoardedQuestionSheet";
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
    <>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
        tabBar={(props) => <TabBar {...props} />}
      >
        <Tabs.Screen name="flight" options={{ title: "Flight" }} />
        <Tabs.Screen name="next" options={{ title: "What's next?" }} />
        <Tabs.Screen name="map" options={{ title: "Map" }} />
        <Tabs.Screen name="assistant" options={{ title: "Assistant" }} />
      </Tabs>
      <BoardedQuestionSheet />
    </>
  );
}

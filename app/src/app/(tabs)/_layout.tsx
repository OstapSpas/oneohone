import { Redirect, Tabs } from "expo-router";
import { useEffect } from "react";

import colors from "@/colors";
import { BoardedQuestionSheet } from "@/components/BoardedQuestionSheet";
import { TabBar } from "@/components/TabBar";
import { useStore } from "@/store";
import { useT } from "@/i18n/useT";

const REFRESH_EVERY_MS = 60000;

export default function TabsLayout() {
  const t = useT();
  const ticket = useStore((state) => state.ticket);
  const exploreAirport = useStore((state) => state.exploreAirport);
  const refreshFlight = useStore((state) => state.refreshFlight);

  useEffect(() => {
    refreshFlight();
    const timer = setInterval(refreshFlight, REFRESH_EVERY_MS);
    return () => clearInterval(timer);
  }, [refreshFlight]);

  if (!ticket && !exploreAirport) {
    return <Redirect href="/onboarding" />;
  }

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
        tabBar={(props) => <TabBar {...props} />}
      >
        <Tabs.Screen name="flight" options={{ title: t("tabFlight") }} />
        <Tabs.Screen name="next" options={{ title: t("tabNext") }} />
        <Tabs.Screen name="map" options={{ title: t("tabMap") }} />
        <Tabs.Screen name="assistant" options={{ title: t("tabAssistant") }} />
        <Tabs.Screen name="to-airport" options={{ title: t("getToAirport") }} />
      </Tabs>
      <BoardedQuestionSheet />
    </>
  );
}

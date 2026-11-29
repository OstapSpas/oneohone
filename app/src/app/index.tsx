import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import colors from "@/colors";
import { useStore } from "@/store";

export default function Index() {
  const ticket = useStore((state) => state.ticket);
  const exploreAirport = useStore((state) => state.exploreAirport);
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());

  useEffect(() => {
    const unsubscribe = useStore.persist.onFinishHydration(() => setHydrated(true));
    return unsubscribe;
  }, []);

  if (!hydrated) {
    return (
      <View className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator color={colors.blue} />
      </View>
    );
  }

  if (!ticket && exploreAirport) {
    return <Redirect href="/next" />;
  }

  if (!ticket) {
    return <Redirect href="/onboarding" />;
  }

  return <Redirect href="/flight" />;
}

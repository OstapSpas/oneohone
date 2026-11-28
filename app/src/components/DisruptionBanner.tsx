import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { disruptionTitle } from "@/format";
import { useStore } from "@/store";

export function DisruptionBanner() {
  const insets = useSafeAreaInsets();
  const mode = useStore((state) => state.mode);
  const flight = useStore((state) => state.flight);

  if (mode !== "disruption") {
    return null;
  }

  return (
    <Pressable
      onPress={() => router.push("/disruption")}
      className="flex-row items-center gap-4 bg-danger px-5 pb-4 active:opacity-90"
      style={{ paddingTop: insets.top + 12 }}
      accessibilityRole="button"
    >
      <Icon name="warning" color="white" size={26} />
      <View className="flex-1">
        <Text className="text-lg font-bold text-white">{disruptionTitle(flight)}</Text>
        <Text className="text-base text-white">What to do and your rights</Text>
      </View>
      <Icon name="chevronRight" color="white" />
    </Pressable>
  );
}

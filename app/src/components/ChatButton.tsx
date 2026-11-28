import { router } from "expo-router";
import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";

const TAB_BAR_HEIGHT = 72;

export function ChatButton() {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={() => router.push("/chat")}
      accessibilityLabel="Open AI assistant"
      className="absolute right-5 h-16 w-16 items-center justify-center rounded-full bg-primary shadow-lg active:bg-primary-pressed"
      style={{ bottom: insets.bottom + TAB_BAR_HEIGHT + 16 }}
    >
      <Icon name="chat" color="white" size={28} />
    </Pressable>
  );
}

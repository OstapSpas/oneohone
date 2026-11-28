import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, Text, View } from "react-native";

import { Icon, type IconName } from "@/components/Icon";

interface TabInfo {
  label: string;
  icon: IconName;
}

const TABS: Record<string, TabInfo> = {
  flight: { label: "Flight", icon: "plane" },
  next: { label: "What's next?", icon: "compass" },
  map: { label: "Map", icon: "map" },
};

export function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View className="flex-row border-t border-border bg-bg pt-3" style={{ paddingBottom: insets.bottom + 10 }}>
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) {
          return null;
        }
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            onPress={() => navigateToTab(route.key)}
            className="flex-1 items-center gap-1"
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
          >
            <Icon name={tab.icon} color={focused ? "primary" : "muted"} size={26} />
            <Text className={`text-sm font-medium ${focused ? "text-primary" : "text-muted"}`}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

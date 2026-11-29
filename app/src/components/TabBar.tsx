import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, Text, View } from "react-native";

import { Icon, type IconName } from "@/components/Icon";
import type { TextKey } from "@/i18n/translate";
import { useT } from "@/i18n/useT";

interface TabInfo {
  label: TextKey;
  icon: IconName;
}

const TABS: Record<string, TabInfo> = {
  flight: { label: "tabFlight", icon: "plane" },
  next: { label: "tabNext", icon: "compass" },
  map: { label: "tabMap", icon: "map" },
  assistant: { label: "tabAssistant", icon: "chat" },
};

const PARENT_TAB: Record<string, string> = {
  "to-airport": "flight",
};

function isTabFocused(routeName: string, currentName: string): boolean {
  return routeName === currentName || PARENT_TAB[currentName] === routeName;
}

export function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const t = useT();
  return (
    <View
      className="flex-row gap-1.5 border-t border-line bg-card px-2.5 pt-2"
      style={{ paddingBottom: insets.bottom + 12 }}
    >
      {state.routes.map((route) => {
        const tab = TABS[route.name];
        if (!tab) {
          return null;
        }
        const focused = isTabFocused(route.name, state.routes[state.index].name);
        const boxClass = focused ? "bg-blue-soft" : "active:bg-bg";
        const textClass = focused ? "font-inter-bold text-blue" : "font-inter-medium text-muted";
        return (
          <Pressable
            key={route.key}
            onPress={() => navigateToTab(route.key)}
            className={`h-[58px] flex-1 items-center justify-center gap-1 rounded-2xl ${boxClass}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
          >
            <Icon name={tab.icon} color={focused ? "blue" : "muted"} size={22} />
            <Text className={`text-[12px] ${textClass}`}>{t(tab.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

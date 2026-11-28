/**
 * Корінь застосунку: провайдери + рендер активного екрана.
 *
 * Навігація власна (див. src/navigation.tsx), тому тут лише мапа
 * «імʼя екрана -> компонент».
 */
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useNav, NavProvider, type ScreenName } from './src/navigation';
import { AppProvider, useApp } from './src/state/AppContext';
import { colors, radius, space } from './src/theme';
import { AppText } from './src/components/ui';

import ChatScreen from './src/pages/ChatScreen';
import ComplaintScreen from './src/pages/ComplaintScreen';
import FlightScreen from './src/pages/FlightScreen';
import HomeScreen from './src/pages/HomeScreen';
import HotelsScreen from './src/pages/HotelsScreen';
import LocateScreen from './src/pages/LocateScreen';
import MapScreen from './src/pages/MapScreen';
import RightsScreen from './src/pages/RightsScreen';
import ScanScreen from './src/pages/ScanScreen';
import TransitScreen from './src/pages/TransitScreen';

const SCREENS: Record<ScreenName, React.ComponentType> = {
  home: HomeScreen,
  scan: ScanScreen,
  flight: FlightScreen,
  map: MapScreen,
  chat: ChatScreen,
  locate: LocateScreen,
  transit: TransitScreen,
  hotels: HotelsScreen,
  rights: RightsScreen,
  complaint: ComplaintScreen,
};

/** Нижня панель — лише для 5 головних розділів. */
const TABS: { screen: ScreenName; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { screen: 'home', icon: 'home', label: 'Головна' },
  { screen: 'flight', icon: 'airplane', label: 'Рейс' },
  { screen: 'map', icon: 'map', label: 'Карта' },
  { screen: 'chat', icon: 'chatbubble-ellipses', label: 'AI' },
  { screen: 'transit', icon: 'bus', label: 'Транспорт' },
];

function BottomBar() {
  const nav = useNav();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, space.sm) }]}>
      {TABS.map((tab) => {
        const active = nav.screen === tab.screen;
        return (
          <Pressable
            key={tab.screen}
            onPress={() => nav.navigate(tab.screen, {}, { replace: true })}
            style={styles.tab}
          >
            <View style={[styles.tabIcon, active && styles.tabIconActive]}>
              <Ionicons
                name={active ? tab.icon : (`${tab.icon}-outline` as keyof typeof Ionicons.glyphMap)}
                size={21}
                color={active ? colors.accent : colors.textFaint}
              />
            </View>
            <AppText variant="caption" color={active ? colors.accent : colors.textFaint}>
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function Shell() {
  const nav = useNav();
  const { ticket } = useApp();
  const Current = SCREENS[nav.screen];
  const showBar = TABS.some((tab) => tab.screen === nav.screen);

  // без квитка екран рейсу показує запрошення сканувати
  useEffect(() => {
    if (nav.screen === 'flight' && !ticket) {
      nav.navigate('scan', {}, { replace: true });
    }
  }, [nav, ticket]);

  return (
    <View style={styles.root}>
      <Current />
      {showBar ? <BottomBar /> : null}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <NavProvider>
          <StatusBar style="light" />
          <Shell />
        </NavProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  bottomBar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: space.sm,
    backgroundColor: colors.bgElevated,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
    ...Platform.select({
      ios: {
        shadowColor: colors.black,
        shadowOpacity: 0.5,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: -4 },
      },
      android: { elevation: 12 },
    }),
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 2,
  },
  tabIcon: {
    width: 42,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  tabIconActive: {
    backgroundColor: colors.accentGlow,
  },
});

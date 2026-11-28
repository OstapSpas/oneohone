/**
 * Навігація: власний легкий стек на стані, без react-navigation.
 *
 * Причина: react-navigation тягне reanimated, gesture-handler і worklets —
 * кілька нативних модулів, які на Expo Go іноді не збираються. Для 10 екранів
 * власний стек дає повний контроль, нуль зайвих залежностей і працює всюди.
 */
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type ScreenName =
  | 'home'
  | 'scan'
  | 'flight'
  | 'map'
  | 'chat'
  | 'locate'
  | 'transit'
  | 'hotels'
  | 'rights'
  | 'complaint';

export interface NavParams {
  /** Пункт призначення для карти: place_id */
  toPlaceId?: string;
  /** Стартова точка для карти: node_id або place_id */
  fromNode?: string;
  /** Показувати екран у режимі збою (скасований рейс) */
  disruption?: boolean;
  /** Фільтр категорій для карти */
  category?: string;
}

interface NavigateOptions {
  /** Замінити поточний екран замість додавання в стек (для табів) */
  replace?: boolean;
}

interface NavContextValue {
  screen: ScreenName;
  params: NavParams;
  canGoBack: boolean;
  navigate: (screen: ScreenName, params?: NavParams, options?: NavigateOptions) => void;
  goBack: () => void;
  /** Скинути стек до кореня (наприклад, після скасування квитка) */
  resetTo: (screen: ScreenName, params?: NavParams) => void;
}

const NavContext = createContext<NavContextValue | null>(null);

interface Entry {
  screen: ScreenName;
  params: NavParams;
}

export function NavProvider({
  children,
  initial = 'home',
}: {
  children: React.ReactNode;
  initial?: ScreenName;
}) {
  const [stack, setStack] = useState<Entry[]>([{ screen: initial, params: {} }]);

  const navigate = useCallback(
    (screen: ScreenName, params: NavParams = {}, options: NavigateOptions = {}) => {
      setStack((prev) => {
        // повторний тап по активному табу не має плодити історію
        const current = prev[prev.length - 1];
        if (current.screen === screen && options.replace) {
          return [...prev.slice(0, -1), { screen, params }];
        }
        if (options.replace) {
          return [...prev.slice(0, -1), { screen, params }];
        }
        return [...prev, { screen, params }];
      });
    },
    [],
  );

  const goBack = useCallback(() => {
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  const resetTo = useCallback((screen: ScreenName, params: NavParams = {}) => {
    setStack([{ screen, params }]);
  }, []);

  const value = useMemo<NavContextValue>(() => {
    const current = stack[stack.length - 1];
    return {
      screen: current.screen,
      params: current.params,
      canGoBack: stack.length > 1,
      navigate,
      goBack,
      resetTo,
    };
  }, [stack, navigate, goBack, resetTo]);

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): NavContextValue {
  const context = useContext(NavContext);
  if (!context) throw new Error('useNav має викликатись усередині <NavProvider>');
  return context;
}

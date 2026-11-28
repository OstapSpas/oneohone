/**
 * Глобальний стан BUD Buddy — маленький власний стор на React Context.
 *
 * Навмисно без Redux/Zustand: стану мало (квиток, рейс, місце, історія чату),
 * а зайва бібліотека на хакатоні — це зайва точка відмови.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import * as api from '../api/client';
import type { ChatMessage, FlightStatus, Ticket } from '../api/types';

const STORAGE_KEY = 'budbuddy:v1';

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

interface Persisted {
  ticket: Ticket | null;
  pushToken: string | null;
}

interface AppState extends Persisted {
  flight: FlightStatus | null;
  flightLoading: boolean;
  flightError: string | null;
  currentPlaceId: string | null;
  currentPlaceName: string | null;
  chatHistory: ChatMessage[];
  hydrated: boolean;
}

interface AppActions {
  setTicket: (ticket: Ticket | null) => Promise<void>;
  refreshFlight: (silent?: boolean) => Promise<void>;
  setCurrentPlace: (placeId: string | null, name?: string | null) => void;
  setPushToken: (token: string | null) => Promise<void>;
  pushChat: (message: ChatMessage) => void;
  resetChat: () => void;
}

type AppContextValue = AppState & AppActions;

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>({
    ticket: null,
    pushToken: null,
    flight: null,
    flightLoading: false,
    flightError: null,
    currentPlaceId: null,
    currentPlaceName: null,
    chatHistory: [],
    hydrated: false,
  });
  const hydratedRef = useRef(false);

  // --- відновлення стану з диска ---------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!cancelled && raw) {
          const saved = JSON.parse(raw) as Partial<Persisted>;
          setState((prev) => ({
            ...prev,
            ticket: saved.ticket ?? null,
            pushToken: saved.pushToken ?? null,
          }));
        }
      } catch {
        /* пошкоджений кеш — просто стартуємо з нуля */
      } finally {
        hydratedRef.current = true;
        if (!cancelled) setState((prev) => ({ ...prev, hydrated: true }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // --- збереження на диск -----------------------------------------------
  useEffect(() => {
    if (!state.hydrated) return;
    const payload: Persisted = { ticket: state.ticket, pushToken: state.pushToken };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload)).catch(() => {
      /* диск може бути недоступний — не критично */
    });
  }, [state.ticket, state.pushToken, state.hydrated]);

  const setTicket = useCallback(async (ticket: Ticket | null) => {
    setState((prev) => ({ ...prev, ticket, flight: null, flightError: null }));
  }, []);

  const refreshFlight = useCallback(
    async (silent = false) => {
      const flightIata = state.ticket?.flight_iata;
      if (!flightIata) return;

      if (!silent) {
        setState((prev) => ({ ...prev, flightLoading: true, flightError: null }));
      }
      try {
        const flight = await api.getFlight(flightIata, state.ticket?.date);
        setState((prev) => ({ ...prev, flight, flightLoading: false, flightError: null }));
      } catch (error) {
        const detail = error instanceof api.ApiError ? error.friendly : 'Не вдалось оновити рейс';
        setState((prev) => ({ ...prev, flightLoading: false, flightError: detail }));
      }
    },
    [state.ticket?.flight_iata, state.ticket?.date],
  );

  // автозавантаження рейсу, коли зʼявився квиток
  useEffect(() => {
    if (state.hydrated && state.ticket && !state.flight && !state.flightLoading) {
      void refreshFlight();
    }
  }, [state.hydrated, state.ticket, state.flight, state.flightLoading, refreshFlight]);

  const setCurrentPlace = useCallback((placeId: string | null, name?: string | null) => {
    setState((prev) => ({
      ...prev,
      currentPlaceId: placeId,
      currentPlaceName: name ?? (placeId ? prev.currentPlaceName : null),
    }));
  }, []);

  const setPushToken = useCallback(async (token: string | null) => {
    setState((prev) => ({ ...prev, pushToken: token }));
  }, []);

  // Реєстрація ExpoPushToken на фізичному пристрої. На браузері та емуляторі
  // push недоступний — це лише пропускається, без помилок і з нульовим UX-впливом.
  useEffect(() => {
    if (!state.hydrated || !state.ticket) return;
    if (Platform.OS === 'web' || !Device.isDevice) return;

    void (async () => {
      try {
        const Notifications = await import('expo-notifications');
        const current = await Notifications.getPermissionsAsync();
        let granted = current.granted;
        if (!granted) {
          const asked = await Notifications.requestPermissionsAsync();
          granted = asked.granted;
        }
        if (!granted) return;

        const token = (await Notifications.getExpoPushTokenAsync()).data;
        if (!token) return;
        await setPushToken(token);
        await api.registerPushToken(token, state.ticket!.flight_iata);
      } catch {
        // Push — бонусна функція: відсутній проєкт-id, сервер чи дозвіл не
        // повинні ламати основний сценічний застосунок.
      }
    })();
  }, [state.hydrated, state.ticket, setPushToken]);

  const pushChat = useCallback((message: ChatMessage) => {
    setState((prev) => ({ ...prev, chatHistory: [...prev.chatHistory, message] }));
  }, []);

  const resetChat = useCallback(() => {
    setState((prev) => ({ ...prev, chatHistory: [] }));
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      ...state,
      setTicket,
      refreshFlight,
      setCurrentPlace,
      setPushToken,
      pushChat,
      resetChat,
    }),
    [state, setTicket, refreshFlight, setCurrentPlace, setPushToken, pushChat, resetChat],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp має викликатись усередині <AppProvider>');
  return context;
}

/**
 * Global app state (zustand). Ticket, profile and chat history persist across
 * launches; the live flight status is always re-fetched.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { api } from "@/api";
import type { FlightStatus, Need, Ticket, UiChatMessage } from "@/types";

export type Lang = "en" | "uk" | "hu";

const DISRUPTED: FlightStatus["status"][] = ["delayed", "cancelled"];
/** EU261 kicks in at 3h delay; we warn from 2h so the banner shows early. */
const DISRUPTION_DELAY_MIN = 120;

export const isDisrupted = (f: FlightStatus | null | undefined) =>
  !!f && DISRUPTED.includes(f.status) && (f.status === "cancelled" || (f.delay_min ?? 0) >= DISRUPTION_DELAY_MIN);

interface AppState {
  // persisted
  ticket: Ticket | null;
  lang: Lang;
  needs: Need[];
  chat: UiChatMessage[];
  /** node_id from "Where am I?" (sign photo) */
  locationNode: string | null;

  // runtime
  flight: FlightStatus | null;
  flightLoading: boolean;
  flightError: string | null;
  hydrated: boolean;

  setTicket: (t: Ticket | null) => void;
  setLang: (l: Lang) => void;
  toggleNeed: (n: Need) => void;
  setLocationNode: (n: string | null) => void;
  refreshFlight: () => Promise<void>;
  sendChat: (text: string) => Promise<void>;
  clearChat: () => void;
  reset: () => void;
}

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      ticket: null,
      lang: "en",
      needs: [],
      chat: [],
      locationNode: null,

      flight: null,
      flightLoading: false,
      flightError: null,
      hydrated: false,

      setTicket: (ticket) => set({ ticket, flight: null }),
      setLang: (lang) => set({ lang }),
      toggleNeed: (n) =>
        set((s) => ({ needs: s.needs.includes(n) ? s.needs.filter((x) => x !== n) : [...s.needs, n] })),
      setLocationNode: (locationNode) => set({ locationNode }),

      refreshFlight: async () => {
        const { ticket } = get();
        if (!ticket) return;
        set({ flightLoading: true, flightError: null });
        try {
          const flight = await api.getFlight(ticket.flight_iata, ticket.date);
          set({ flight, flightLoading: false });
        } catch (e) {
          set({ flightLoading: false, flightError: e instanceof Error ? e.message : String(e) });
        }
      },

      sendChat: async (text) => {
        const message = text.trim();
        if (!message) return;
        const { ticket, flight, lang, needs, locationNode, chat } = get();
        const userMsg: UiChatMessage = { id: uid(), role: "user", content: message };
        set({ chat: [...chat, userMsg] });
        try {
          const res = await api.chat({
            message,
            lang,
            ticket,
            flight,
            location_node: locationNode,
            needs,
            history: chat.slice(-10).map(({ role, content }) => ({ role, content })),
          });
          set((s) => ({
            chat: [
              ...s.chat,
              { id: uid(), role: "assistant", content: res.answer, sources: res.sources, confidence: res.confidence, actions: res.actions },
            ],
          }));
        } catch {
          set((s) => ({
            chat: [...s.chat, { id: uid(), role: "assistant", content: "Sorry, I couldn't reach the server. Try again.", confidence: "low" }],
          }));
        }
      },
      clearChat: () => set({ chat: [] }),

      reset: () => set({ ticket: null, flight: null, needs: [], chat: [], locationNode: null }),
    }),
    {
      name: "bud-buddy",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ ticket, lang, needs, chat, locationNode }) => ({ ticket, lang, needs, chat, locationNode }),
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);

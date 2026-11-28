import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { getFlight, sendChat } from "@/api";
import type { FlightStatus, Need, Ticket, UiChatMessage } from "@/types";

export type Lang = "en" | "uk" | "hu";
export type Mode = "normal" | "disruption";

const DISRUPTION_DELAY_MIN = 120;

export function isDisrupted(flight: FlightStatus | null): boolean {
  if (!flight) {
    return false;
  }
  if (flight.status === "cancelled") {
    return true;
  }
  const delay = flight.delay_min ?? 0;
  return delay >= DISRUPTION_DELAY_MIN;
}

export function maskPnr(pnr: string): string {
  return pnr.slice(0, 2) + "****";
}

function makeId(): string {
  return Date.now().toString() + Math.random().toString().slice(2, 8);
}

interface AppState {
  ticket: Ticket | null;
  flight: FlightStatus | null;
  locationNode: string | null;
  needs: Need[];
  lang: Lang;
  mode: Mode;
  chat: UiChatMessage[];
  flightLoading: boolean;
  chatLoading: boolean;

  setTicket: (ticket: Ticket | null) => void;
  setLocationNode: (node: string | null) => void;
  toggleNeed: (need: Need) => void;
  setLang: (lang: Lang) => void;
  refreshFlight: () => Promise<void>;
  askBuddy: (text: string) => Promise<void>;
  reset: () => void;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      ticket: null,
      flight: null,
      locationNode: null,
      needs: [],
      lang: "en",
      mode: "normal",
      chat: [],
      flightLoading: false,
      chatLoading: false,

      setTicket: (ticket) => set({ ticket, flight: null, mode: "normal" }),

      setLocationNode: (node) => set({ locationNode: node }),

      toggleNeed: (need) => {
        const needs = get().needs;
        if (needs.includes(need)) {
          set({ needs: needs.filter((item) => item !== need) });
        } else {
          set({ needs: [...needs, need] });
        }
      },

      setLang: (lang) => set({ lang }),

      refreshFlight: async () => {
        const ticket = get().ticket;
        if (!ticket) {
          return;
        }
        set({ flightLoading: true });
        try {
          const flight = await getFlight(ticket.flight_iata, ticket.date);
          const mode = isDisrupted(flight) ? "disruption" : "normal";
          set({ flight, mode });
        } finally {
          set({ flightLoading: false });
        }
      },

      askBuddy: async (text) => {
        const message = text.trim();
        if (!message) {
          return;
        }
        const state = get();
        const userMessage: UiChatMessage = { id: makeId(), role: "user", content: message };
        const history = state.chat.slice(-10).map((item) => ({ role: item.role, content: item.content }));
        set({ chat: [...state.chat, userMessage], chatLoading: true });

        let reply: UiChatMessage;
        try {
          const response = await sendChat({
            message,
            lang: state.lang,
            ticket: state.ticket,
            flight: state.flight,
            location_node: state.locationNode,
            needs: state.needs,
            history,
          });
          reply = {
            id: makeId(),
            role: "assistant",
            content: response.answer,
            sources: response.sources,
            confidence: response.confidence,
            actions: response.actions,
          };
        } catch {
          reply = {
            id: makeId(),
            role: "assistant",
            content: "Sorry, I couldn't reach the server. Please try again.",
            confidence: "low",
          };
        }
        set({ chat: [...get().chat, reply], chatLoading: false });
      },

      reset: () => set({ ticket: null, flight: null, locationNode: null, needs: [], mode: "normal", chat: [] }),
    }),
    {
      name: "bud-buddy",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        ticket: state.ticket,
        locationNode: state.locationNode,
        needs: state.needs,
        lang: state.lang,
        chat: state.chat,
      }),
    },
  ),
);

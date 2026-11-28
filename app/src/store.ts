import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { getFlight, sendChat } from "@/api";
import type { FlightStatus, Need, Ticket, UiChatMessage } from "@/types";

export type Lang = "en" | "uk" | "hu" | "sk";
export type Mode = "home" | "airport" | "disruption";

export const LANGUAGES: Lang[] = ["en", "uk", "hu", "sk"];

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

const DEPARTED_GRACE_MIN = 15;

export function hasDeparted(flight: FlightStatus | null): boolean {
  if (!flight || flight.status === "cancelled") {
    return false;
  }
  if (flight.status === "departed") {
    return true;
  }
  const departure = flight.estimated_dep ?? flight.scheduled_dep;
  if (!departure) {
    return false;
  }
  return Date.now() - new Date(departure).getTime() > DEPARTED_GRACE_MIN * 60000;
}

function pickMode(atAirport: boolean, flight: FlightStatus | null): Mode {
  if (isDisrupted(flight) && !hasDeparted(flight)) {
    return "disruption";
  }
  if (atAirport) {
    return "airport";
  }
  return "home";
}

function makeId(): string {
  return Date.now().toString() + Math.random().toString().slice(2, 8);
}

interface AppState {
  ticket: Ticket | null;
  draftTicket: Ticket | null;
  atAirport: boolean;
  flight: FlightStatus | null;
  locationNode: string | null;
  needs: Need[];
  lang: Lang;
  mode: Mode;
  chat: UiChatMessage[];
  flightLoading: boolean;
  chatLoading: boolean;

  setDraftTicket: (ticket: Ticket | null) => void;
  confirmDraftTicket: () => void;
  setAtAirport: (atAirport: boolean) => void;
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
      draftTicket: null,
      atAirport: false,
      flight: null,
      locationNode: null,
      needs: [],
      lang: "en",
      mode: "home",
      chat: [],
      flightLoading: false,
      chatLoading: false,

      setDraftTicket: (ticket) => set({ draftTicket: ticket }),

      confirmDraftTicket: () => {
        const draft = get().draftTicket;
        if (!draft) {
          return;
        }
        set({ ticket: draft, draftTicket: null, flight: null, chat: [], mode: pickMode(get().atAirport, null) });
      },

      setAtAirport: (atAirport) => set({ atAirport, mode: pickMode(atAirport, get().flight) }),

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
          const flight = await getFlight(ticket.flight_iata, ticket.date, { from: ticket.from, to: ticket.to });
          set({ flight, mode: pickMode(get().atAirport, flight) });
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

      reset: () =>
        set({
          ticket: null,
          draftTicket: null,
          atAirport: false,
          flight: null,
          locationNode: null,
          needs: [],
          mode: "home",
          chat: [],
        }),
    }),
    {
      name: "bud-buddy",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        ticket: state.ticket,
        atAirport: state.atAirport,
        locationNode: state.locationNode,
        needs: state.needs,
        lang: state.lang,
        chat: state.chat,
        mode: state.mode,
      }),
    },
  ),
);

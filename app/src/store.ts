import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { getFlight, sendChat } from "@/api";
import { addMinutes } from "@/format";
import type { FlightStatus, Need, Ticket, UiChatMessage } from "@/types";

export type Lang = "en" | "uk" | "hu" | "sk";
export type Mode = "home" | "airport" | "delayed" | "disruption";
export type FlightState = "on_time" | "delayed" | "cancelled";
export type ReportedStatus = "delayed" | "cancelled";

export const LANGUAGES: Lang[] = ["en", "uk", "hu", "sk"];

const DELAY_THRESHOLD_MIN = 15;
const REPORTED_DELAY_MIN = 145;

export function flightState(flight: FlightStatus | null): FlightState {
  if (!flight) {
    return "on_time";
  }
  if (flight.status === "cancelled") {
    return "cancelled";
  }
  const delay = flight.delay_min ?? 0;
  if (flight.status === "delayed" || delay >= DELAY_THRESHOLD_MIN) {
    return "delayed";
  }
  return "on_time";
}

function pickMode(atAirport: boolean, flight: FlightStatus | null): Mode {
  const state = flightState(flight);
  if (state === "cancelled") {
    return "disruption";
  }
  if (state === "delayed") {
    return "delayed";
  }
  if (atAirport) {
    return "airport";
  }
  return "home";
}

function delayFlight(flight: FlightStatus, minutes: number): FlightStatus {
  return {
    ...flight,
    status: "delayed",
    delay_min: minutes,
    estimated_dep: addMinutes(flight.scheduled_dep, minutes),
    estimated_arr: addMinutes(flight.scheduled_arr, minutes),
    boarding_start: addMinutes(flight.boarding_start, minutes),
  };
}

function cancelFlight(flight: FlightStatus): FlightStatus {
  return {
    ...flight,
    status: "cancelled",
    delay_min: null,
    estimated_dep: null,
    estimated_arr: null,
    boarding_start: null,
    gate: null,
  };
}

function applyReport(flight: FlightStatus, reported: ReportedStatus | null): FlightStatus {
  if (reported === "cancelled") {
    return cancelFlight(flight);
  }
  if (reported === "delayed") {
    return delayFlight(flight, REPORTED_DELAY_MIN);
  }
  return flight;
}

function makeId(): string {
  return Date.now().toString() + Math.random().toString().slice(2, 8);
}

interface AppState {
  ticket: Ticket | null;
  draftTicket: Ticket | null;
  atAirport: boolean;
  flight: FlightStatus | null;
  reportedStatus: ReportedStatus | null;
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
  reportFlightStatus: (state: FlightState) => Promise<void>;
  askBuddy: (text: string) => Promise<void>;
  clearChat: () => void;
  reset: () => void;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      ticket: null,
      draftTicket: null,
      atAirport: false,
      flight: null,
      reportedStatus: null,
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
        set({
          ticket: draft,
          draftTicket: null,
          flight: null,
          reportedStatus: null,
          chat: [],
          mode: pickMode(get().atAirport, null),
        });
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
          const liveFlight = await getFlight(ticket.flight_iata, ticket.date);
          const flight = applyReport(liveFlight, get().reportedStatus);
          set({ flight, mode: pickMode(get().atAirport, flight) });
        } finally {
          set({ flightLoading: false });
        }
      },

      reportFlightStatus: async (state) => {
        if (state === "on_time") {
          set({ reportedStatus: null });
        } else {
          set({ reportedStatus: state });
        }
        await get().refreshFlight();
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

      clearChat: () => set({ chat: [] }),

      reset: () =>
        set({
          ticket: null,
          draftTicket: null,
          atAirport: false,
          flight: null,
          reportedStatus: null,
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

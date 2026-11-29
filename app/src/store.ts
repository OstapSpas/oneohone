import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { detectAirportAt, getFlight, isServerUnreachable, sendChat, setDemoBoardingIn, setDemoFlightStatus, toggleMockGatePhase } from "@/api";
import { getFlightState, hasDeparted, hasLanded, type FlightState } from "@/flightState";
import { addMinutes, cityName, localIsoDate, minutesBetween } from "@/format";
import { readCoordinates, type Coordinates } from "@/location";
import { LANGUAGES as LANGUAGE_LIST, translate, type Lang } from "@/i18n/translate";
import { isPositionFresh } from "@/position";
import type {
  DetectResponse,
  FlightStatus,
  NavDestination,
  NavigationState,
  NavPosition,
  Need,
  Route,
  Ticket,
  UiChatMessage,
} from "@/types";

export type { Lang } from "@/i18n/translate";
export { LANGUAGES } from "@/i18n/translate";
export type Mode = "home" | "airport" | "delayed" | "disruption";
export type ReportedStatus = "delayed" | "cancelled" | "missed";

export interface CurrentAirport {
  iata: string;
  name: string;
  city: string;
  hasMap: boolean;
  mapBuilding: boolean;
}

export interface ExploreAirport {
  iata: string;
  city: string;
}

export interface NearestAirport {
  iata: string;
  km: number;
  timeZone: string | null;
}

export const DEFAULT_AIRPORT = "BUD";

const EMPTY_NAVIGATION: NavigationState = {
  airport: DEFAULT_AIRPORT,
  destination: null,
  position: null,
  route: null,
};

const MAP_BUILD_STATUSES = ["queued", "running"];

function nearestFromDetection(result: DetectResponse): NearestAirport | null {
  if (!result.airport || result.distance_m === null) {
    return null;
  }
  return { iata: result.airport.iata, km: result.distance_m / 1000, timeZone: result.airport.timezone ?? null };
}

function airportFromDetection(result: DetectResponse): CurrentAirport | null {
  const found = result.airport;
  if (!found || !result.at_airport) {
    return null;
  }
  const buildStatus = result.map_build?.status ?? "none";
  return {
    iata: found.iata,
    name: found.name,
    city: found.city ?? cityName(found.iata),
    hasMap: found.has_map,
    mapBuilding: MAP_BUILD_STATUSES.includes(buildStatus),
  };
}

const REPORTED_DELAY_MIN = 145;
const MISSED_MINUTES_AGO = 10;
const MINUTE_MS = 60000;

function pickMode(atAirport: boolean, flight: FlightStatus | null, boarded: boolean | null): Mode {
  const state = getFlightState(flight, boarded);
  if (state === "cancelled" || state === "missed") {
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

function departFlight(flight: FlightStatus): FlightStatus {
  const departure = localIsoDate(Date.now() - MISSED_MINUTES_AGO * MINUTE_MS);
  const flightLength = minutesBetween(flight.scheduled_dep, flight.scheduled_arr) ?? 0;
  return {
    ...flight,
    status: "departed",
    delay_min: null,
    estimated_dep: departure,
    actual_dep: departure,
    estimated_arr: addMinutes(departure, flightLength),
  };
}

function applyReport(flight: FlightStatus, reported: ReportedStatus | null): FlightStatus {
  if (reported === "cancelled") {
    return cancelFlight(flight);
  }
  if (reported === "delayed") {
    return delayFlight(flight, REPORTED_DELAY_MIN);
  }
  if (reported === "missed") {
    return departFlight(flight);
  }
  return flight;
}

function chatAirport(explore: ExploreAirport | null, airport: CurrentAirport | null, navigation: NavigationState): string {
  if (explore) {
    return explore.iata;
  }
  if (airport) {
    return airport.iata;
  }
  return navigation.airport || DEFAULT_AIRPORT;
}

function navAirportFor(explore: ExploreAirport | null, airport: CurrentAirport | null): string {
  if (explore) {
    return explore.iata;
  }
  if (airport) {
    return airport.iata;
  }
  return DEFAULT_AIRPORT;
}

function chatLocationNode(navigation: NavigationState, legacyNode: string | null): string | null {
  if (navigation.airport !== DEFAULT_AIRPORT && isPositionFresh(navigation.position)) {
    return navigation.position ? navigation.position.nodeId : null;
  }
  return legacyNode;
}

function makeId(): string {
  return Date.now().toString() + Math.random().toString().slice(2, 8);
}

interface AppState {
  ticket: Ticket | null;
  draftTicket: Ticket | null;
  airport: CurrentAirport | null;
  userPosition: Coordinates | null;
  nearestAirport: NearestAirport | null;
  atAirport: boolean;
  atAirportManual: boolean;
  locationAsked: boolean;
  exploreAirport: ExploreAirport | null;
  exploreOffered: boolean;
  flight: FlightStatus | null;
  reportedStatus: ReportedStatus | null;
  boarded: boolean | null;
  locationNode: string | null;
  needs: Need[];
  lang: Lang;
  mode: Mode;
  chat: UiChatMessage[];
  navigation: NavigationState;
  flightLoading: boolean;
  serverError: boolean;
  chatLoading: boolean;

  setDraftTicket: (ticket: Ticket | null) => void;
  confirmDraftTicket: (flight: FlightStatus | null) => void;
  answerBoarding: (boarded: boolean) => void;
  setAtAirport: (atAirport: boolean) => void;
  setLocationAsked: () => void;
  startExplore: (airport: ExploreAirport) => void;
  stopExplore: () => void;
  setExploreOffered: () => void;
  detectAirport: () => Promise<void>;
  setLocationNode: (node: string | null) => void;
  toggleNeed: (need: Need) => void;
  setLang: (lang: Lang) => void;
  refreshFlight: () => Promise<void>;
  reportFlightStatus: (state: FlightState) => Promise<void>;
  toggleMockBoarding: () => Promise<void>;
  askBuddy: (text: string) => Promise<void>;
  startChat: (text: string) => Promise<void>;
  addAssistantNote: (text: string) => void;
  clearChat: () => void;
  setNavAirport: (airport: string) => void;
  setDestination: (destination: NavDestination | null) => void;
  setNavPosition: (position: NavPosition | null) => void;
  setNavRoute: (route: Route | null) => void;
  reset: () => void;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      ticket: null,
      draftTicket: null,
      airport: null,
      userPosition: null,
      nearestAirport: null,
      atAirport: false,
      atAirportManual: false,
      locationAsked: false,
      exploreAirport: null,
      exploreOffered: false,
      flight: null,
      reportedStatus: null,
      boarded: null,
      locationNode: null,
      needs: [],
      lang: "en",
      mode: "home",
      chat: [],
      navigation: EMPTY_NAVIGATION,
      flightLoading: false,
      serverError: false,
      chatLoading: false,

      setDraftTicket: (ticket) => set({ draftTicket: ticket }),

      confirmDraftTicket: (flight) => {
        const draft = get().draftTicket;
        if (!draft) {
          return;
        }
        const missed = hasDeparted(flight) && !hasLanded(flight);
        const boarded = missed ? false : null;
        set({
          ticket: draft,
          draftTicket: null,
          exploreAirport: null,
          flight,
          reportedStatus: null,
          boarded,
          chat: [],
          mode: pickMode(get().atAirport, flight, boarded),
        });
      },

      answerBoarding: (boarded) =>
        set({ boarded, mode: pickMode(get().atAirport, get().flight, boarded) }),

      setAtAirport: (atAirport) =>
        set({ atAirport, atAirportManual: atAirport, mode: pickMode(atAirport, get().flight, get().boarded) }),

      setLocationAsked: () => set({ locationAsked: true }),

      startExplore: (airport) => {
        set({ exploreAirport: airport, exploreOffered: true, chat: [] });
        get().setNavAirport(airport.iata);
      },

      stopExplore: () => {
        set({ exploreAirport: null, chat: [] });
        get().setNavAirport(navAirportFor(null, get().airport));
      },

      setExploreOffered: () => set({ exploreOffered: true }),

      detectAirport: async () => {
        const coordinates = await readCoordinates();
        if (!coordinates) {
          set({ userPosition: null, nearestAirport: null });
          return;
        }
        let result: DetectResponse;
        try {
          result = await detectAirportAt(coordinates.lat, coordinates.lon);
        } catch {
          set({ userPosition: coordinates, nearestAirport: null });
          return;
        }
        const airport = airportFromDetection(result);
        const atAirport = airport !== null || get().atAirportManual;
        set({
          airport,
          userPosition: coordinates,
          nearestAirport: nearestFromDetection(result),
          atAirport,
          mode: pickMode(atAirport, get().flight, get().boarded),
        });
        get().setNavAirport(navAirportFor(get().exploreAirport, airport));
      },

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
          const liveFlight = await getFlight(ticket.flight_iata, ticket.date, { from: ticket.from, to: ticket.to });
          const flight = applyReport(liveFlight, get().reportedStatus);
          set({ flight, serverError: false, mode: pickMode(get().atAirport, flight, get().boarded) });
        } catch (error) {
          set({ serverError: isServerUnreachable(error) });
        } finally {
          set({ flightLoading: false });
        }
      },

      reportFlightStatus: async (state) => {
        const ticket = get().ticket;
        if (ticket) {
          await setDemoFlightStatus(ticket.flight_iata, state).catch(() => null);
        }
        if (state === "on_time") {
          set({ reportedStatus: null, boarded: null });
        } else if (state === "missed") {
          set({ reportedStatus: "missed", boarded: false });
        } else {
          set({ reportedStatus: state });
        }
        await get().refreshFlight();
      },

      toggleMockBoarding: async () => {
        const minutes = toggleMockGatePhase();
        const ticket = get().ticket;
        if (ticket) {
          await setDemoBoardingIn(ticket.flight_iata, minutes).catch(() => null);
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
            location_node: chatLocationNode(state.navigation, state.locationNode),
            needs: state.needs,
            history,
            airport: chatAirport(state.exploreAirport, state.airport, state.navigation),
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
            content: translate(state.lang, "chatServerError"),
            confidence: "low",
          };
        }
        set({ chat: [...get().chat, reply], chatLoading: false });
      },

      startChat: async (text) => {
        set({ chat: [] });
        await get().askBuddy(text);
      },

      addAssistantNote: (text) => {
        const note: UiChatMessage = { id: makeId(), role: "assistant", content: text };
        set({ chat: [...get().chat, note] });
      },

      clearChat: () => set({ chat: [] }),

      setNavAirport: (airport) => {
        if (get().navigation.airport === airport) {
          return;
        }
        set({ navigation: { ...EMPTY_NAVIGATION, airport } });
      },

      setDestination: (destination) => set({ navigation: { ...get().navigation, destination, route: null } }),

      setNavPosition: (position) => set((state) => ({
        navigation: { ...state.navigation, position, route: position ? state.navigation.route : null },
      })),

      setNavRoute: (route) => set((state) => ({
        navigation: { ...state.navigation, route: state.navigation.destination ? route : null },
      })),

      reset: () =>
        set({
          ticket: null,
          draftTicket: null,
          exploreAirport: null,
          atAirport: get().airport !== null,
          atAirportManual: false,
          flight: null,
          reportedStatus: null,
          boarded: null,
          locationNode: null,
          needs: [],
          mode: "home",
          chat: [],
          navigation: { ...get().navigation, destination: null, route: null },
        }),
    }),
    {
      name: "bud-buddy",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        ticket: state.ticket,
        atAirport: state.atAirport,
        atAirportManual: state.atAirportManual,
        locationAsked: state.locationAsked,
        exploreAirport: state.exploreAirport,
        exploreOffered: state.exploreOffered,
        boarded: state.boarded,
        locationNode: state.locationNode,
        needs: state.needs,
        lang: state.lang,
        chat: state.chat,
        navigation: { airport: state.navigation.airport },
        mode: state.mode,
      }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<AppState> | undefined;
        const lang = saved?.lang && LANGUAGE_LIST.includes(saved.lang) ? saved.lang : "en";
        const savedAirport = saved?.navigation?.airport ?? current.navigation.airport;
        const navigation = current.navigation === EMPTY_NAVIGATION ? { ...current.navigation, airport: savedAirport } : current.navigation;
        return { ...current, ...saved, lang, navigation };
      },
    },
  ),
);

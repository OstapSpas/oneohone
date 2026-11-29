import { router } from "expo-router";

import { departureDelay } from "@/delayRights";
import { getFlightState } from "@/flightState";
import { flightNumber, shortDate, shortDuration } from "@/format";
import { useStore } from "@/store";
import type { FlightStatus, Ticket } from "@/types";
import { useLang, useT, type TFunction } from "@/i18n/useT";
import type { Lang } from "@/i18n/translate";

function rightsQuestion(ticket: Ticket, flight: FlightStatus | null, boarded: boolean | null, t: TFunction, lang: Lang): string {
  const params = {
    flight: flightNumber(ticket.flight_iata),
    from: ticket.from,
    to: ticket.to,
    date: shortDate(ticket.date, lang),
  };
  const state = getFlightState(flight, boarded);
  if (state === "cancelled") {
    return t("chatCancelled", params);
  }
  if (state === "missed") {
    return t("chatMissed", params);
  }
  if (state === "delayed" && flight) {
    return t("chatDelayed", { ...params, delay: shortDuration(departureDelay(flight)) });
  }
  return t("topicRightsQuestion");
}

export function useAskAboutRights(): () => void {
  const t = useT();
  const lang = useLang();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const boarded = useStore((state) => state.boarded);
  const startChat = useStore((state) => state.startChat);

  return () => {
    const question = ticket ? rightsQuestion(ticket, flight, boarded, t, lang) : t("topicRightsQuestion");
    router.navigate("/assistant");
    startChat(question);
  };
}

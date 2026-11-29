import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ArrivedView } from "@/components/ArrivedView";
import { CancelledView } from "@/components/CancelledView";
import { DelayedView } from "@/components/DelayedView";
import { ExploreFlightView } from "@/components/ExploreFlightView";
import { FlightProblemSheet } from "@/components/FlightProblemSheet";
import { MissedView } from "@/components/MissedView";
import { OnTimeView } from "@/components/OnTimeView";
import { Overlay } from "@/components/Overlay";
import { RemoveFlightPopup } from "@/components/RemoveFlightPopup";
import { ServerError } from "@/components/ServerError";
import { ViewErrorBoundary } from "@/components/ViewErrorBoundary";
import { cityName, flightNumber } from "@/format";
import { getFlightState, type FlightState, type TripPhase } from "@/flightState";
import { useStore } from "@/store";
import type { FlightStatus, Ticket } from "@/types";
import { useTripPhase } from "@/useTripPhase";
import { useT } from "@/i18n/useT";

type OverlayKind = "none" | "remove" | "problem";

interface FlightContentProps {
  ticket: Ticket;
  flight: FlightStatus | null;
  boarded: boolean | null;
  phase: TripPhase;
  onClose: () => void;
  onRetry: () => void;
}

function FlightView({ ticket, flight, boarded, phase, onClose }: Omit<FlightContentProps, "onRetry">) {
  if (phase === "arrived") {
    return <ArrivedView ticket={ticket} flight={flight} onClose={onClose} />;
  }
  const state = getFlightState(flight, boarded);
  if (flight && state === "cancelled") {
    return <CancelledView ticket={ticket} flight={flight} onClose={onClose} />;
  }
  if (flight && state === "missed") {
    return <MissedView ticket={ticket} flight={flight} onClose={onClose} />;
  }
  if (flight && state === "delayed") {
    return <DelayedView ticket={ticket} flight={flight} onClose={onClose} />;
  }
  return <OnTimeView ticket={ticket} flight={flight} onClose={onClose} />;
}

function FlightContent({ ticket, flight, boarded, phase, onClose, onRetry }: FlightContentProps) {
  const viewKey = `${phase}|${String(boarded)}|${flight ? flight.status : ""}|${flight ? flight.updated_at : ""}`;
  return (
    <ViewErrorBoundary resetKey={viewKey} onRetry={onRetry}>
      <FlightView ticket={ticket} flight={flight} boarded={boarded} phase={phase} onClose={onClose} />
    </ViewErrorBoundary>
  );
}

function TicketFlight() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const boarded = useStore((state) => state.boarded);
  const flightLoading = useStore((state) => state.flightLoading);
  const serverError = useStore((state) => state.serverError);
  const refreshFlight = useStore((state) => state.refreshFlight);
  const reportFlightStatus = useStore((state) => state.reportFlightStatus);
  const reset = useStore((state) => state.reset);
  const phase = useTripPhase();
  const [overlay, setOverlay] = useState<OverlayKind>("none");

  if (!ticket) {
    return null;
  }

  function removeFlight() {
    setOverlay("none");
    reset();
    router.replace("/onboarding");
  }

  function chooseStatus(state: FlightState) {
    setOverlay("none");
    reportFlightStatus(state);
  }

  const flightText = t("flightToCity", { flight: flightNumber(ticket.flight_iata), city: cityName(ticket.to) });
  const routeText = `${flightNumber(ticket.flight_iata)} · ${ticket.from} → ${ticket.to}`;

  return (
    <>
      <ScrollView
        className="flex-1 bg-bg"
        contentContainerClassName="px-5"
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={flightLoading} onRefresh={refreshFlight} />}
      >
        {serverError ? (
          <View className="mb-3">
            <ServerError onRetry={refreshFlight} />
          </View>
        ) : null}
        <FlightContent ticket={ticket} flight={flight} boarded={boarded} phase={phase} onClose={() => setOverlay("remove")} onRetry={refreshFlight} />
      </ScrollView>

      <Overlay visible={overlay !== "none"} onClose={() => setOverlay("none")}>
        {overlay === "remove" ? (
          <RemoveFlightPopup
            flightText={flightText}
            onRemove={removeFlight}
            onKeep={() => setOverlay("none")}
            onReportProblem={() => setOverlay("problem")}
          />
        ) : null}
        {overlay === "problem" ? <FlightProblemSheet routeText={routeText} onChoose={chooseStatus} /> : null}
      </Overlay>
    </>
  );
}

export default function FlightScreen() {
  const ticket = useStore((state) => state.ticket);
  const exploreAirport = useStore((state) => state.exploreAirport);

  if (!ticket && exploreAirport) {
    return <ExploreFlightView airport={exploreAirport} />;
  }

  return <TicketFlight />;
}

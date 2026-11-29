import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { getRoute } from "@/api";
import { busTrip, CITY_MIN_KM, kmFromDepartureAirport, leaveByTime, taxiTrip, travelMinutes } from "@/airportTrip";
import { Button } from "@/components/Button";
import { FadeInUp } from "@/components/FadeInUp";
import { FlightHeader } from "@/components/FlightHeader";
import { FlightTicketTop } from "@/components/FlightTicketTop";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { locationText, useCurrentLocation } from "@/currentLocation";
import { SourceLine } from "@/components/SourceLine";
import { GateBox, Ticket, TicketFieldLabel } from "@/components/Ticket";
import { WayToPlane } from "@/components/WayToPlane";
import { getBoardingPhase, type BoardingPhase } from "@/flightState";
import { cityName, dayLabel, minutesUntil, shortDuration, timeOf } from "@/format";
import { openMap } from "@/navigation";
import { useStore } from "@/store";
import type { FlightStatus, Ticket as TicketData } from "@/types";
import { useArrivalCheck } from "@/useArrivalCheck";
import { useNow } from "@/useNow";
import { useTransit } from "@/useTransit";
import { useLang, useT } from "@/i18n/useT";

const DEFAULT_START_NODE = "skycourt";

const BARCODE_PATTERN = [2, 2, 3, 2, 1, 3];
const BARCODE_REPEATS = 40;

function Barcode() {
  const bars: { key: number; width: number; filled: boolean }[] = [];
  for (let repeat = 0; repeat < BARCODE_REPEATS; repeat++) {
    BARCODE_PATTERN.forEach((width, index) => {
      bars.push({ key: repeat * BARCODE_PATTERN.length + index, width, filled: index % 2 === 0 });
    });
  }
  return (
    <View className="h-[38px] w-full flex-row overflow-hidden rounded">
      {bars.map((bar) => (
        <View key={bar.key} className={bar.filled ? "bg-ink" : "bg-card"} style={{ width: bar.width }} />
      ))}
    </View>
  );
}

function useMinutesToGate(gate: string | null, startNode: string, accessible: boolean): number | null {
  const [minutes, setMinutes] = useState<number | null>(null);

  useEffect(() => {
    if (!gate) {
      setMinutes(null);
      return;
    }
    getRoute(startNode, `gate_${gate.toLowerCase()}`, accessible)
      .then((route) => setMinutes(Math.round(route.minutes)))
      .catch(() => setMinutes(null));
  }, [gate, startNode, accessible]);

  return minutes;
}

interface MainActionProps {
  phase: BoardingPhase;
  airport: string;
  locationName: string | null;
  gate: string | null;
  minutesToBoarding: number | null;
  minutesToGate: number | null;
  cityKm: number | null;
  onAtAirport: () => void;
  onGetToAirport: () => void;
  onPlan: () => void;
  onGoToGate: () => void;
}

function MainAction({
  phase,
  airport,
  locationName,
  gate,
  minutesToBoarding,
  minutesToGate,
  cityKm,
  onAtAirport,
  onGetToAirport,
  onPlan,
  onGoToGate,
}: MainActionProps) {
  const t = useT();
  if (phase === "boarded") {
    return (
      <FadeInUp index={4} className="mt-6 items-center">
        <MonoLabel sizeClass="text-[11px] tracking-[1.4px]" colorClass="text-green-dark">
          {t("goodFlight")}
        </MonoLabel>
      </FadeInUp>
    );
  }

  if (phase === "gate") {
    let title = gate ? t("goToGate", { gate }) : t("goToYourGate");
    if (minutesToGate !== null) {
      title = t("titleMinutes", { title, minutes: minutesToGate });
    }
    return (
      <FadeInUp index={4} className="mt-4">
        <MonoLabel className="self-center" sizeClass="text-[10.5px] tracking-[1.2px]" colorClass="text-orange-dark">
          {t("timeToHeadToGate")}
        </MonoLabel>
        <View className="mt-2.5">
          <Button variant="blue" title={title} icon="navigate" glow onPress={onGoToGate} />
        </View>
      </FadeInUp>
    );
  }

  if (phase === "plan") {
    let title = t("planMyTime");
    if (minutesToBoarding !== null) {
      title = `${title} · ${shortDuration(minutesToBoarding)}`;
    }
    return (
      <FadeInUp index={4} className="mt-4">
        <View className="flex-row items-center gap-[7px] self-center">
          <View className="h-[7px] w-[7px] rounded-full bg-green" />
          <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]" colorClass="text-green-dark">
            {locationName ? t("youAreAtCity", { airport, city: locationName }) : t("youAreAt", { airport })}
          </MonoLabel>
        </View>
        <View className="mt-2.5">
          <Button variant="ink" title={title} icon="compass" onPress={onPlan} />
        </View>
      </FadeInUp>
    );
  }

  if (cityKm !== null) {
    return (
      <FadeInUp index={4} className="mt-4">
        <View className="flex-row items-center gap-[7px] self-center">
          <Icon name="pin" color="muted" size={13} strokeWidth={2.2} />
          <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]">{t("kmFromAirport", { km: Math.round(cityKm) })}</MonoLabel>
        </View>
        <View className="mt-2.5">
          <Button variant="ink" title={t("getToAirport")} icon="bus" onPress={onGetToAirport} />
        </View>
      </FadeInUp>
    );
  }

  return (
    <FadeInUp index={4} className="mt-[18px]">
      <Button variant="ink" title={t("imAtAirport")} icon="pin" onPress={onAtAirport} />
      <Text onPress={onGetToAirport} accessibilityRole="link" className="mt-1 py-1 text-center font-inter-semibold text-[13px] text-blue">
        {t("notThereYet")}
      </Text>
    </FadeInUp>
  );
}

interface OnTimeViewProps {
  ticket: TicketData;
  flight: FlightStatus | null;
  onClose: () => void;
}

export function OnTimeView({ ticket, flight, onClose }: OnTimeViewProps) {
  const t = useT();
  const lang = useLang();
  const atAirport = useStore((state) => state.atAirport);
  const setAtAirport = useStore((state) => state.setAtAirport);
  const boarded = useStore((state) => state.boarded);
  const locationNode = useStore((state) => state.locationNode);
  const needs = useStore((state) => state.needs);
  const toggleMockBoarding = useStore((state) => state.toggleMockBoarding);
  const detectedAirport = useStore((state) => state.airport);
  const nearestAirport = useStore((state) => state.nearestAirport);
  const now = useNow();

  const gate = flight?.gate ?? null;
  const startNode = locationNode ?? DEFAULT_START_NODE;
  const location = useCurrentLocation();
  const minutesToGate = useMinutesToGate(gate, startNode, needs.includes("wheelchair"));
  const minutesToBoarding = minutesUntil(flight?.boarding_start, now);
  const phase = getBoardingPhase(atAirport, minutesToBoarding, boarded);
  const kmFromAirport = kmFromDepartureAirport(nearestAirport, ticket.from);
  const inCity = phase === "start" && kmFromAirport !== null && kmFromAirport > CITY_MIN_KM;
  const { transit } = useTransit();
  const tripMinutes = travelMinutes(busTrip(transit), taxiTrip(transit));
  useArrivalCheck(inCity);

  function handleAtAirport() {
    setAtAirport(true);
    router.navigate("/next");
  }

  function openToAirport() {
    router.navigate("/to-airport");
  }

  function openGateRoute() {
    if (!gate) {
      router.navigate("/map");
      return;
    }
    openMap({ type: "gate", id: gate });
  }

  const top = <FlightTicketTop ticket={ticket} flight={flight} />;

  const bottom = (
    <>
      <View className="flex-row items-center gap-4 px-5 pb-3 pt-3.5">
        <View>
          <TicketFieldLabel title={t("gate")} />
          <GateBox gate={gate ?? "—"} large pulse={phase === "gate"} onPress={openGateRoute} />
        </View>
        <View className="flex-1">
          <TicketFieldLabel title={t("boarding")} />
          <Text className="mt-2 font-inter-extrabold text-[24px] text-ink">{timeOf(flight?.boarding_start)}</Text>
        </View>
        <View>
          <TicketFieldLabel title={t("seat")} />
          <Text className="mt-2 font-inter-extrabold text-[24px] text-ink">{ticket.seat ?? "—"}</Text>
        </View>
      </View>
      <View className="items-center gap-1.5 px-5 pb-3.5 pt-0.5">
        <Barcode />
        <MonoLabel sizeClass="text-[10px] tracking-[1.2px]">{t("tapToShow")}</MonoLabel>
      </View>
    </>
  );

  return (
    <View>
      <FadeInUp index={0}>
        <FlightHeader label={t("myFlightLabel", { day: dayLabel(ticket.date, lang) })} title={t("toCity", { city: cityName(ticket.to) })} status="on_time" onClose={onClose} />
      </FadeInUp>
      <FadeInUp index={1} className="mt-4">
        <Ticket top={top} bottom={bottom} />
      </FadeInUp>
      <FadeInUp index={2}>
        {flight ? <SourceLine source={flight.source} updatedAt={flight.updated_at} /> : null}
      </FadeInUp>
      <FadeInUp index={3} className="mt-3.5">
        <WayToPlane
          flight={flight}
          phase={phase}
          minutesToBoarding={minutesToBoarding}
          minutesToGate={minutesToGate}
          onGatePress={openGateRoute}
          onBoardingLabelPress={toggleMockBoarding}
          cityTrip={inCity ? { minutes: tripMinutes, leaveBy: leaveByTime(flight, tripMinutes), onPress: openToAirport } : null}
        />
      </FadeInUp>
      <MainAction
        phase={phase}
        airport={detectedAirport?.iata ?? ticket.from}
        locationName={location.zone || location.floor !== null ? locationText(location, t) : null}
        gate={gate}
        minutesToBoarding={minutesToBoarding}
        minutesToGate={minutesToGate}
        cityKm={inCity ? kmFromAirport : null}
        onAtAirport={handleAtAirport}
        onGetToAirport={openToAirport}
        onPlan={() => router.navigate("/next")}
        onGoToGate={openGateRoute}
      />
    </View>
  );
}

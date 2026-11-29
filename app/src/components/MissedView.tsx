import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Text, View } from "react-native";

import { getRoute } from "@/api";
import { Button } from "@/components/Button";
import { DashedLine } from "@/components/DashedLine";
import { DisruptionBanner } from "@/components/DisruptionBanner";
import { FadeInUp } from "@/components/FadeInUp";
import { FlightHeader } from "@/components/FlightHeader";
import { Icon } from "@/components/Icon";
import { SourceLine } from "@/components/SourceLine";
import { AirportCode, Ticket, TicketHeaderRow } from "@/components/Ticket";
import { airlineName, cityName, dayLabel, flightNumber, timeOf } from "@/format";
import { openMap } from "@/navigation";
import { useStore } from "@/store";
import type { FlightStatus, Ticket as TicketData } from "@/types";

const AIRLINE_DESK_PLACE = "info_sky";
const DEFAULT_START_NODE = "skycourt";
const PLANE_SIZE = 20;

function PlaneFlyingAway() {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 1600,
      delay: 600,
      easing: Easing.bezier(0.4, 0, 0.2, 1),
      useNativeDriver: false,
    }).start();
  }, [progress]);

  const left = progress.interpolate({ inputRange: [0, 1], outputRange: ["20%", "100%"] });
  const marginLeft = progress.interpolate({ inputRange: [0, 1], outputRange: [0, -PLANE_SIZE] });
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] });

  return (
    <View className="h-[22px] flex-1 justify-center">
      <DashedLine />
      <Animated.View className="absolute top-px bg-card" style={{ left, marginLeft, opacity, transform: [{ rotate: "45deg" }] }}>
        <Icon name="plane" color="muted" size={PLANE_SIZE} strokeWidth={1} filled />
      </Animated.View>
    </View>
  );
}

interface GreyTimeProps {
  caption: string;
  time: string;
  alignRight?: boolean;
}

function GreyTime({ caption, time, alignRight = false }: GreyTimeProps) {
  return (
    <View className={alignRight ? "items-end" : "items-start"}>
      <Text className="font-inter text-[13px] text-muted">{caption}</Text>
      <Text className="mt-0.5 font-inter-extrabold text-[22px] text-muted">{time}</Text>
    </View>
  );
}

interface MissedViewProps {
  ticket: TicketData;
  flight: FlightStatus;
  onClose: () => void;
}

export function MissedView({ ticket, flight, onClose }: MissedViewProps) {
  const locationNode = useStore((state) => state.locationNode);
  const needs = useStore((state) => state.needs);
  const reset = useStore((state) => state.reset);
  const [deskMinutes, setDeskMinutes] = useState<number | null>(null);

  const airline = airlineName(ticket.airline_iata);
  const departedTime = timeOf(flight.actual_dep ?? flight.estimated_dep ?? flight.scheduled_dep);
  const landsTime = timeOf(flight.estimated_arr ?? flight.scheduled_arr);
  const startNode = locationNode ?? DEFAULT_START_NODE;
  const accessible = needs.includes("wheelchair");

  useEffect(() => {
    getRoute(startNode, AIRLINE_DESK_PLACE, accessible)
      .then((route) => setDeskMinutes(Math.round(route.minutes)))
      .catch(() => setDeskMinutes(null));
  }, [startNode, accessible]);

  function openDeskRoute() {
    openMap({ type: "place", id: AIRLINE_DESK_PLACE });
  }

  function addAnotherFlight() {
    reset();
    router.replace("/onboarding");
  }

  let deskTitle = `Route to ${airline} desk`;
  if (deskMinutes !== null) {
    deskTitle = `${deskTitle} · ${deskMinutes} min`;
  }

  const top = (
    <>
      <TicketHeaderRow left={`${flightNumber(ticket.flight_iata)} · ${airline}`} right={`Terminal ${flight.terminal ?? "—"}`} />
      <View className="mt-3.5 flex-row items-center gap-3.5">
        <AirportCode code={ticket.from} />
        <PlaneFlyingAway />
        <AirportCode code={ticket.to} />
      </View>
      <View className="mt-2 flex-row justify-between">
        <GreyTime caption={`${cityName(ticket.from)} · departed`} time={departedTime} />
        <GreyTime caption={`${cityName(ticket.to)} · lands`} time={landsTime} alignRight />
      </View>
    </>
  );

  const bottom = (
    <View className="gap-2.5 px-5 pb-4 pt-3.5">
      <Text className="font-inter text-[14px] leading-5 text-text2">
        The plane left without you. Don't worry — the <Text className="font-inter-bold text-ink">{airline} desk</Text> can put
        you on the next flight to {cityName(ticket.to)}.
      </Text>
      <View className="flex-row items-start gap-2.5 rounded-[14px] bg-bg px-3 py-2.5">
        <Icon name="info" color="text2" size={17} strokeWidth={2.2} />
        <Text className="flex-1 font-inter text-[13px] leading-[18px] text-text2">
          Missing a flight usually means <Text className="font-inter-bold">no compensation</Text> and a fee for the new ticket.
          Late because of a connecting flight on the same booking?{" "}
          <Text className="font-inter-bold text-blue" onPress={() => router.navigate("/assistant")}>
            Then you are protected →
          </Text>
        </Text>
      </View>
    </View>
  );

  return (
    <View>
      <DisruptionBanner
        kind="missed"
        title="Your flight has already left"
        subtitle={`Departed ${departedTime} · here is what you can do`}
        onPress={openDeskRoute}
      />
      <FadeInUp index={2} className="mt-[22px]">
        <FlightHeader label={`My flight · ${dayLabel(ticket.date)}`} title={`To ${cityName(ticket.to)}`} status="missed" onClose={onClose} />
      </FadeInUp>
      <FadeInUp index={3} className="mt-4">
        <Ticket top={top} bottom={bottom} />
      </FadeInUp>
      <FadeInUp index={4}>
        <SourceLine source={flight.source} updatedAt={flight.updated_at} detail={`departed ${departedTime}`} />
      </FadeInUp>
      <FadeInUp index={5} className="mt-5">
        <Button variant="ink" title={deskTitle} icon="navigate" onPress={openDeskRoute} />
      </FadeInUp>
      <FadeInUp index={5} className="mt-2">
        <Button variant="white" title="Add another flight" icon="plus" height={48} radius={16} fontSize={15} onPress={addAnotherFlight} />
      </FadeInUp>
    </View>
  );
}

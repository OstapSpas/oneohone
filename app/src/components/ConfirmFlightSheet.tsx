import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, Text, View } from "react-native";

import { getFlight } from "@/api";
import { EASE_BOUNCE, EASE_OUT, USE_NATIVE_DRIVER } from "@/animation";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { DashedLine } from "@/components/DashedLine";
import { Icon } from "@/components/Icon";
import { Overlay } from "@/components/Overlay";
import { SheetPanel } from "@/components/SheetPanel";
import { AirportCode, Ticket as TicketShell, TicketFieldLabel, TicketHeaderRow } from "@/components/Ticket";
import { getFlightState } from "@/flightState";
import { airlineName, cityName, flightNumber, passengerShortName, shortDate, timeOf } from "@/format";
import type { FlightStatus, Ticket } from "@/types";

function GlidingPlane() {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 1100, delay: 800, easing: EASE_OUT, useNativeDriver: false }).start();
  }, [progress]);

  const left = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "50%"] });

  return (
    <View className="h-[22px] flex-1 justify-center">
      <DashedLine colorClass="bg-dash" />
      <Animated.View className="absolute top-0 -ml-[11px] bg-card" style={{ left, opacity: progress, transform: [{ rotate: "45deg" }] }}>
        <Icon name="plane" color="blue" size={22} strokeWidth={1} filled />
      </Animated.View>
    </View>
  );
}

function useDropIn(delay: number) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 700, delay, easing: EASE_BOUNCE, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }, [progress, delay]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ["-3deg", "0deg"] });
  return { opacity: progress, transform: [{ translateY }, { rotate }] };
}

function useFadeUp(delay: number) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 500, delay, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }, [progress, delay]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  return { opacity: progress, transform: [{ translateY }] };
}

interface DetailProps {
  label: string;
  value: string;
}

function Detail({ label, value }: DetailProps) {
  return (
    <View className="flex-1">
      <TicketFieldLabel title={label} />
      <Text className="mt-1 font-inter-extrabold text-[20px] uppercase text-ink" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function departureOf(flight: FlightStatus | null): string | null {
  if (!flight) {
    return null;
  }
  return flight.actual_dep ?? flight.estimated_dep ?? flight.scheduled_dep;
}

interface SheetContentProps {
  ticket: Ticket;
  onConfirm: (flight: FlightStatus | null) => void;
  onReject: () => void;
}

function SheetContent({ ticket, onConfirm, onReject }: SheetContentProps) {
  const [flight, setFlight] = useState<FlightStatus | null>(null);
  const ticketStyle = useDropIn(450);
  const buttonsStyle = useFadeUp(900);
  const checkStyle = useFadeUp(600);

  useEffect(() => {
    getFlight(ticket.flight_iata, ticket.date, { from: ticket.from, to: ticket.to })
      .then((foundFlight) => setFlight(foundFlight))
      .catch(() => setFlight(null));
  }, [ticket.flight_iata, ticket.date, ticket.from, ticket.to]);

  const hasPassenger = ticket.passenger_name !== "";
  const flightState = getFlightState(flight, false);

  const top = (
    <>
      <TicketHeaderRow left={`${flightNumber(ticket.flight_iata)} · ${airlineName(ticket.airline_iata)}`} right={shortDate(ticket.date)} />
      <View className="mt-4 flex-row items-center gap-3.5">
        <AirportCode code={ticket.from} size={44} />
        <GlidingPlane />
        <AirportCode code={ticket.to} size={44} />
      </View>
      <View className="mt-1.5 flex-row justify-between">
        <Text className="font-inter text-[14px] text-text2">{cityName(ticket.from)}</Text>
        <Text className="font-inter text-[14px] text-text2">{ticket.to ? cityName(ticket.to) : "—"}</Text>
      </View>
      {flightState !== "on_time" ? (
        <View className="mt-3 flex-row">
          <Badge status={flightState} />
        </View>
      ) : null}
    </>
  );

  const bottom = (
    <View className="flex-row gap-2 px-5 pb-[18px] pt-4">
      <Detail label="Departs" value={timeOf(departureOf(flight))} />
      <Detail label="Seat" value={ticket.seat ?? "—"} />
      <Detail label="Passenger" value={hasPassenger ? passengerShortName(ticket.passenger_name) : "—"} />
    </View>
  );

  return (
    <SheetPanel className="rounded-t-[32px] px-[22px]">
      <View className="mt-3.5 flex-row items-center gap-2">
        <Animated.View className="h-[22px] w-[22px] items-center justify-center rounded-full bg-green-soft" style={checkStyle}>
          <Icon name="check" color="green-dark" size={14} strokeWidth={3} />
        </Animated.View>
        <Text className="font-mono text-[11px] tracking-[1.4px] text-green-dark">
          {hasPassenger ? "BOARDING PASS SCANNED" : "FLIGHT FOUND"}
        </Text>
      </View>
      <Text className="mb-5 mt-2.5 font-inter-extrabold text-[30px] leading-[33px] tracking-[-0.7px] text-ink">Is this your flight?</Text>

      <Animated.View style={ticketStyle}>
        <TicketShell top={top} bottom={bottom} />
      </Animated.View>

      <Animated.View className="mt-6 gap-2.5" style={buttonsStyle}>
        <Button variant="blue" title="Yes, that's my flight" width="full" height={58} fontSize={17} shine onPress={() => onConfirm(flight)} />
        <Pressable onPress={onReject} className="h-12 items-center justify-center rounded-[14px] active:bg-field">
          <Text className="font-inter-semibold text-[16px] text-ink">Enter manually</Text>
        </Pressable>
      </Animated.View>
    </SheetPanel>
  );
}

interface ConfirmFlightSheetProps {
  ticket: Ticket | null;
  onConfirm: (flight: FlightStatus | null) => void;
  onReject: () => void;
}

export function ConfirmFlightSheet({ ticket, onConfirm, onReject }: ConfirmFlightSheetProps) {
  return (
    <Overlay visible={ticket !== null} onClose={onReject} blur>
      {ticket ? <SheetContent ticket={ticket} onConfirm={onConfirm} onReject={onReject} /> : null}
    </Overlay>
  );
}

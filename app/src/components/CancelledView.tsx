import { router } from "expo-router";
import { Text, View } from "react-native";

import { Button } from "@/components/Button";
import { DashedLine } from "@/components/DashedLine";
import { DisruptionBanner } from "@/components/DisruptionBanner";
import { FadeInUp } from "@/components/FadeInUp";
import { FlightHeader } from "@/components/FlightHeader";
import { Icon } from "@/components/Icon";
import { SourceLine } from "@/components/SourceLine";
import { AirportCode, Ticket, TicketHeaderRow } from "@/components/Ticket";
import { airlineName, cityName, dayLabel, flightNumber, timeOf } from "@/format";
import type { FlightStatus, Ticket as TicketData } from "@/types";

function CancelledRoute() {
  return (
    <View className="h-[22px] flex-1 justify-center">
      <DashedLine />
      <View className="absolute left-1/2 top-0 -ml-[11px] h-[22px] w-[22px] items-center justify-center rounded-full bg-red-soft">
        <Icon name="close" color="red" size={12} strokeWidth={3.5} />
      </View>
    </View>
  );
}

interface StruckTimeProps {
  caption: string;
  time: string;
  alignRight?: boolean;
}

function StruckTime({ caption, time, alignRight = false }: StruckTimeProps) {
  return (
    <View className={alignRight ? "items-end" : "items-start"}>
      <Text className="font-inter text-[13px] text-muted">{caption}</Text>
      <Text className="mt-0.5 font-inter-extrabold text-[22px] text-faded line-through">{time}</Text>
    </View>
  );
}

interface CancelledViewProps {
  ticket: TicketData;
  flight: FlightStatus;
  onClose: () => void;
}

export function CancelledView({ ticket, flight, onClose }: CancelledViewProps) {
  const airline = airlineName(ticket.airline_iata);

  const top = (
    <>
      <TicketHeaderRow left={`${flightNumber(ticket.flight_iata)} · ${airline}`} right={`Terminal ${flight.terminal ?? "—"}`} />
      <View className="mt-3.5 flex-row items-center gap-3.5">
        <AirportCode code={ticket.from} />
        <CancelledRoute />
        <AirportCode code={ticket.to} />
      </View>
      <View className="mt-2 flex-row justify-between">
        <StruckTime caption={`${cityName(ticket.from)} · departs`} time={timeOf(flight.scheduled_dep)} />
        <StruckTime caption={`${cityName(ticket.to)} · arrives`} time={timeOf(flight.scheduled_arr)} alignRight />
      </View>
    </>
  );

  const bottom = (
    <Text className="px-5 pb-4 pt-3.5 font-inter text-[14px] leading-5 text-text2">
      No boarding today. Don't leave the airport yet — go to the{" "}
      <Text className="font-inter-bold text-ink">{airline} desk</Text> to choose a new flight or a refund.
    </Text>
  );

  return (
    <View>
      <DisruptionBanner kind="cancelled" title="Your flight is cancelled" subtitle="See what to do and your rights" />
      <FadeInUp index={2} className="mt-[14px]">
        <FlightHeader label={`My flight · ${dayLabel(ticket.date)}`} title={`To ${cityName(ticket.to)}`} status="cancelled" onClose={onClose} />
      </FadeInUp>
      <FadeInUp index={3} className="mt-4">
        <Ticket top={top} bottom={bottom} />
      </FadeInUp>
      <FadeInUp index={4}>
        <SourceLine source={flight.source} updatedAt={flight.updated_at} />
      </FadeInUp>
      <FadeInUp index={5} className="mt-[22px]">
        <Button variant="red" title="What should I do?" onPress={() => router.push("/disruption")} />
      </FadeInUp>
    </View>
  );
}

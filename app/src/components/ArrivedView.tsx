import { router } from "expo-router";
import { Text, View } from "react-native";

import { Button } from "@/components/Button";
import { FadeInUp } from "@/components/FadeInUp";
import { FlightHeader } from "@/components/FlightHeader";
import { FlightTicketTop } from "@/components/FlightTicketTop";
import { MonoLabel } from "@/components/MonoLabel";
import { SourceLine } from "@/components/SourceLine";
import { Ticket, TicketFieldLabel } from "@/components/Ticket";
import { cityName, flightNumber, timeOf } from "@/format";
import { useStore } from "@/store";
import type { FlightStatus, Ticket as TicketData } from "@/types";

interface ArrivedViewProps {
  ticket: TicketData;
  flight: FlightStatus | null;
  onClose: () => void;
}

export function ArrivedView({ ticket, flight, onClose }: ArrivedViewProps) {
  const airport = useStore((state) => state.airport);
  const city = airport && airport.iata === ticket.to ? airport.city : cityName(ticket.to);

  function openExitRoute() {
    router.navigate({ pathname: "/map", params: { routeTo: "exit" } });
  }

  const bottom = (
    <View className="flex-row items-center gap-4 px-5 pb-4 pt-3.5">
      <View className="flex-1">
        <TicketFieldLabel title="Arrived" />
        <Text className="mt-2 font-inter-extrabold text-[24px] text-ink">
          {timeOf(flight?.estimated_arr ?? flight?.scheduled_arr)}
        </Text>
      </View>
      <View>
        <TicketFieldLabel title="Seat" />
        <Text className="mt-2 font-inter-extrabold text-[24px] text-ink">{ticket.seat ?? "—"}</Text>
      </View>
    </View>
  );

  return (
    <View>
      <FadeInUp index={0}>
        <FlightHeader label={`Landed · ${flightNumber(ticket.flight_iata)}`} title={`Welcome to ${city}`} status="on_time" onClose={onClose} />
      </FadeInUp>
      <FadeInUp index={1} className="mt-4">
        <Ticket top={<FlightTicketTop ticket={ticket} flight={flight} />} bottom={bottom} />
      </FadeInUp>
      <FadeInUp index={2}>
        {flight ? <SourceLine source={flight.source} updatedAt={flight.updated_at} /> : null}
      </FadeInUp>
      <FadeInUp index={3} className="mt-4">
        <MonoLabel className="self-center" sizeClass="text-[10.5px] tracking-[1.2px]" colorClass="text-green-dark">
          {`You're at ${ticket.to} · ${city}`}
        </MonoLabel>
        <View className="mt-2.5">
          <Button variant="blue" title="To the nearest exit" icon="navigate" glow onPress={openExitRoute} />
        </View>
      </FadeInUp>
    </View>
  );
}

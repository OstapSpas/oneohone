import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { getExitRoute } from "@/api";

import { Button } from "@/components/Button";
import { FadeInUp } from "@/components/FadeInUp";
import { FlightHeader } from "@/components/FlightHeader";
import { FlightTicketTop } from "@/components/FlightTicketTop";
import { MonoLabel } from "@/components/MonoLabel";
import { SourceLine } from "@/components/SourceLine";
import { Ticket, TicketFieldLabel } from "@/components/Ticket";
import { cityName, flightNumber, timeOf } from "@/format";
import { openMap } from "@/navigation";
import { isPositionFresh } from "@/position";
import { useStore } from "@/store";
import type { FlightStatus, Ticket as TicketData } from "@/types";
import { useT } from "@/i18n/useT";

function useMinutesToExit(): number | null {
  const navigation = useStore((state) => state.navigation);
  const needs = useStore((state) => state.needs);
  const [minutes, setMinutes] = useState<number | null>(null);
  const accessible = needs.includes("wheelchair");
  const position = navigation.position;
  const startNode = position && isPositionFresh(position) ? position.nodeId : null;

  useEffect(() => {
    if (!startNode) {
      setMinutes(null);
      return;
    }
    getExitRoute(startNode, accessible, navigation.airport)
      .then((route) => setMinutes(Math.max(1, Math.round(route.minutes))))
      .catch(() => setMinutes(null));
  }, [startNode, accessible, navigation.airport]);

  return minutes;
}

interface ArrivedViewProps {
  ticket: TicketData;
  flight: FlightStatus | null;
  onClose: () => void;
}

export function ArrivedView({ ticket, flight, onClose }: ArrivedViewProps) {
  const t = useT();
  const airport = useStore((state) => state.airport);
  const city = airport && airport.iata === ticket.to ? airport.city : cityName(ticket.to);
  const minutesToExit = useMinutesToExit();
  const exitTitle = minutesToExit === null ? t("nearestExit") : t("nearestExitMinutes", { minutes: minutesToExit });

  const bottom = (
    <View className="flex-row items-center gap-4 px-5 pb-4 pt-3.5">
      <View className="flex-1">
        <TicketFieldLabel title={t("arrived")} />
        <Text className="mt-2 font-inter-extrabold text-[24px] text-ink">
          {timeOf(flight?.estimated_arr ?? flight?.scheduled_arr)}
        </Text>
      </View>
      <View>
        <TicketFieldLabel title={t("seat")} />
        <Text className="mt-2 font-inter-extrabold text-[24px] text-ink">{ticket.seat ?? "—"}</Text>
      </View>
    </View>
  );

  return (
    <View>
      <FadeInUp index={0}>
        <FlightHeader label={t("landedLabel", { flight: flightNumber(ticket.flight_iata) })} title={t("welcomeTo", { city })} status="on_time" onClose={onClose} />
      </FadeInUp>
      <FadeInUp index={1} className="mt-4">
        <Ticket top={<FlightTicketTop ticket={ticket} flight={flight} />} bottom={bottom} />
      </FadeInUp>
      <FadeInUp index={2}>
        {flight ? <SourceLine source={flight.source} updatedAt={flight.updated_at} /> : null}
      </FadeInUp>
      <FadeInUp index={3} className="mt-4">
        <MonoLabel className="self-center" sizeClass="text-[10.5px] tracking-[1.2px]" colorClass="text-green-dark">
          {t("youAreAtCity", { airport: ticket.to, city })}
        </MonoLabel>
        <View className="mt-2.5">
          <Button variant="blue" title={exitTitle} icon="navigate" glow onPress={() => openMap({ type: "exit" })} />
        </View>
      </FadeInUp>
    </View>
  );
}

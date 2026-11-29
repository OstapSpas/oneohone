import { Text, View } from "react-native";

import { DashedLine } from "@/components/DashedLine";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { AirportCode, TicketHeaderRow } from "@/components/Ticket";
import { flightAirline, cityName, flightNumber, minutesBetween, shortDuration, timeOf } from "@/format";
import type { FlightStatus, Ticket } from "@/types";
import { useT } from "@/i18n/useT";

function RouteWithPlane() {
  return (
    <View className="h-[22px] flex-1 justify-center">
      <DashedLine colorClass="bg-dash" />
      <View className="absolute left-1/2 top-px -ml-2.5 bg-card" style={{ transform: [{ rotate: "45deg" }] }}>
        <Icon name="plane" color="blue" size={20} strokeWidth={1} filled />
      </View>
    </View>
  );
}

interface TimeColumnProps {
  caption: string;
  time: string;
  alignRight?: boolean;
}

function TimeColumn({ caption, time, alignRight = false }: TimeColumnProps) {
  return (
    <View className={alignRight ? "items-end" : "items-start"}>
      <Text className="font-inter text-[13px] text-muted">{caption}</Text>
      <Text className="mt-0.5 font-inter-extrabold text-[22px] text-ink">{time}</Text>
    </View>
  );
}

interface FlightTicketTopProps {
  ticket: Ticket;
  flight: FlightStatus | null;
}

export function FlightTicketTop({ ticket, flight }: FlightTicketTopProps) {
  const t = useT();
  const duration = minutesBetween(flight?.scheduled_dep, flight?.scheduled_arr);
  return (
    <>
      <TicketHeaderRow
        left={`${flightNumber(ticket.flight_iata)} · ${flightAirline(ticket.airline_iata, flight)}`}
        right={t("terminalValue", { terminal: flight?.terminal ?? "—" })}
      />
      <View className="mt-3.5 flex-row items-center gap-3.5">
        <AirportCode code={ticket.from} />
        <RouteWithPlane />
        <AirportCode code={ticket.to} />
      </View>
      <View className="mt-2 flex-row items-end justify-between">
        <TimeColumn caption={t("departsCaption", { city: cityName(ticket.from) })} time={timeOf(flight?.estimated_dep ?? flight?.scheduled_dep)} />
        {duration !== null ? (
          <MonoLabel className="pb-[5px]" sizeClass="text-[11px]">
            {shortDuration(duration)}
          </MonoLabel>
        ) : null}
        <TimeColumn caption={t("arrivesCaption", { city: cityName(ticket.to) })} time={timeOf(flight?.estimated_arr ?? flight?.scheduled_arr)} alignRight />
      </View>
    </>
  );
}

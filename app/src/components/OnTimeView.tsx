import { router } from "expo-router";
import { Text, View } from "react-native";

import { Button } from "@/components/Button";
import { DashedLine } from "@/components/DashedLine";
import { FadeInUp } from "@/components/FadeInUp";
import { FlightHeader } from "@/components/FlightHeader";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { SourceLine } from "@/components/SourceLine";
import { AirportCode, GateBox, Ticket, TicketFieldLabel, TicketHeaderRow } from "@/components/Ticket";
import { WayToPlane } from "@/components/WayToPlane";
import { airlineName, cityName, dayLabel, flightNumber, minutesBetween, shortDuration, timeOf } from "@/format";
import { useStore } from "@/store";
import type { FlightStatus, Ticket as TicketData } from "@/types";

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

interface OnTimeViewProps {
  ticket: TicketData;
  flight: FlightStatus | null;
  onClose: () => void;
}

export function OnTimeView({ ticket, flight, onClose }: OnTimeViewProps) {
  const setAtAirport = useStore((state) => state.setAtAirport);
  const boarded = useStore((state) => state.boarded);
  const duration = minutesBetween(flight?.scheduled_dep, flight?.scheduled_arr);

  function handleAtAirport() {
    setAtAirport(true);
    router.navigate("/next");
  }

  const top = (
    <>
      <TicketHeaderRow
        left={`${flightNumber(ticket.flight_iata)} · ${airlineName(ticket.airline_iata)}`}
        right={`Terminal ${flight?.terminal ?? "—"}`}
      />
      <View className="mt-3.5 flex-row items-center gap-3.5">
        <AirportCode code={ticket.from} />
        <RouteWithPlane />
        <AirportCode code={ticket.to} />
      </View>
      <View className="mt-2 flex-row items-end justify-between">
        <TimeColumn caption={`${cityName(ticket.from)} · departs`} time={timeOf(flight?.estimated_dep ?? flight?.scheduled_dep)} />
        {duration !== null ? (
          <MonoLabel className="pb-[5px]" sizeClass="text-[11px]">
            {shortDuration(duration)}
          </MonoLabel>
        ) : null}
        <TimeColumn caption={`${cityName(ticket.to)} · arrives`} time={timeOf(flight?.estimated_arr ?? flight?.scheduled_arr)} alignRight />
      </View>
    </>
  );

  const bottom = (
    <>
      <View className="flex-row items-center gap-4 px-5 pb-3 pt-3.5">
        <View>
          <TicketFieldLabel title="Gate" />
          <GateBox gate={flight?.gate ?? "—"} large />
        </View>
        <View className="flex-1">
          <TicketFieldLabel title="Boarding" />
          <Text className="mt-2 font-inter-extrabold text-[24px] text-ink">{timeOf(flight?.boarding_start)}</Text>
        </View>
        <View>
          <TicketFieldLabel title="Seat" />
          <Text className="mt-2 font-inter-extrabold text-[24px] text-ink">{ticket.seat ?? "—"}</Text>
        </View>
      </View>
      <View className="items-center gap-1.5 px-5 pb-3.5 pt-0.5">
        <Barcode />
        <MonoLabel sizeClass="text-[10px] tracking-[1.2px]">Tap to show at the gate</MonoLabel>
      </View>
    </>
  );

  return (
    <View>
      <FadeInUp index={0}>
        <FlightHeader label={`My flight · ${dayLabel(ticket.date)}`} title={`To ${cityName(ticket.to)}`} status="on_time" onClose={onClose} />
      </FadeInUp>
      <FadeInUp index={1} className="mt-4">
        <Ticket top={top} bottom={bottom} />
      </FadeInUp>
      <FadeInUp index={2}>
        {flight ? <SourceLine source={flight.source} updatedAt={flight.updated_at} /> : null}
      </FadeInUp>
      <FadeInUp index={3} className="mt-3.5">
        <WayToPlane flight={flight} />
      </FadeInUp>
      {boarded === true ? (
        <FadeInUp index={4} className="mt-6 items-center">
          <MonoLabel sizeClass="text-[11px] tracking-[1.4px]" colorClass="text-green-dark">
            Have a good flight ✈
          </MonoLabel>
        </FadeInUp>
      ) : (
        <FadeInUp index={4} className="mt-[18px]">
          <Button variant="ink" title="I'm at the airport" icon="pin" onPress={handleAtAirport} />
        </FadeInUp>
      )}
    </View>
  );
}

import { Text, View } from "react-native";

import { AirlineDeskButton } from "@/components/AirlineDeskButton";
import { DashedLine } from "@/components/DashedLine";
import { DisruptionBanner } from "@/components/DisruptionBanner";
import { FadeInUp } from "@/components/FadeInUp";
import { FlightHeader } from "@/components/FlightHeader";
import { Icon } from "@/components/Icon";
import { SourceLine } from "@/components/SourceLine";
import { AirportCode, Ticket, TicketHeaderRow } from "@/components/Ticket";
import { flightAirline, cityName, dayLabel, flightNumber, timeOf } from "@/format";
import type { FlightStatus, Ticket as TicketData } from "@/types";
import { useLang, useT } from "@/i18n/useT";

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
  const t = useT();
  const lang = useLang();
  const airline = flightAirline(ticket.airline_iata, flight);

  const top = (
    <>
      <TicketHeaderRow left={`${flightNumber(ticket.flight_iata)} · ${airline}`} right={t("terminalValue", { terminal: flight.terminal ?? "—" })} />
      <View className="mt-3.5 flex-row items-center gap-3.5">
        <AirportCode code={ticket.from} />
        <CancelledRoute />
        <AirportCode code={ticket.to} />
      </View>
      <View className="mt-2 flex-row justify-between">
        <StruckTime caption={t("departsCaption", { city: cityName(ticket.from) })} time={timeOf(flight.scheduled_dep)} />
        <StruckTime caption={t("arrivesCaption", { city: cityName(ticket.to) })} time={timeOf(flight.scheduled_arr)} alignRight />
      </View>
    </>
  );

  const bottom = (
    <Text className="px-5 pb-4 pt-3.5 font-inter text-[14px] leading-5 text-text2">
      {t("cancelledNoteStart")}{" "}
      <Text className="font-inter-bold text-ink">{t("airlineDesk", { airline })}</Text> {t("cancelledNoteEnd")}
    </Text>
  );

  return (
    <View>
      <DisruptionBanner kind="cancelled" title={t("cancelledTitle")} subtitle={t("cancelledBannerHint")} />
      <FadeInUp index={2} className="mt-[14px]">
        <FlightHeader label={t("myFlightLabel", { day: dayLabel(ticket.date, lang) })} title={t("toCity", { city: cityName(ticket.to) })} status="cancelled" onClose={onClose} />
      </FadeInUp>
      <FadeInUp index={3} className="mt-4">
        <Ticket top={top} bottom={bottom} />
      </FadeInUp>
      <FadeInUp index={4}>
        <SourceLine source={flight.source} updatedAt={flight.updated_at} />
      </FadeInUp>
      <FadeInUp index={5} className="mt-[22px]">
        <AirlineDeskButton airline={airline} />
      </FadeInUp>
    </View>
  );
}

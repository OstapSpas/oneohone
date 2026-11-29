import { router } from "expo-router";
import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import colors from "@/colors";
import { Button } from "@/components/Button";
import { DisruptionBanner } from "@/components/DisruptionBanner";
import { FadeInUp } from "@/components/FadeInUp";
import { FlightHeader } from "@/components/FlightHeader";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { SourceLine } from "@/components/SourceLine";
import { AirportCode, GateBox, Ticket, TicketFieldLabel, TicketHeaderRow } from "@/components/Ticket";
import { flightAirline, cityName, dayLabel, flightNumber, minutesBetween, shortDuration, timeOf } from "@/format";
import type { FlightStatus, Ticket as TicketData } from "@/types";
import { useLang, useT } from "@/i18n/useT";

const LONG_DELAY_MIN = 120;
const ARC_PATH = "M4 44 Q60 -8 116 44";

function DelayArc({ duration }: { duration: number | null }) {
  return (
    <View className="relative h-[54px] flex-1">
      <Svg width="100%" height="100%" viewBox="0 0 120 50" preserveAspectRatio="none">
        <Path d={ARC_PATH} fill="none" stroke={colors.line} strokeWidth={2.5} strokeDasharray="4 5" />
        <Path d={ARC_PATH} fill="none" stroke={colors.orange} strokeWidth={3} strokeLinecap="round" strokeDasharray="72 220" />
      </Svg>
      <View className="absolute -bottom-1 -left-0.5 h-[26px] w-[26px] items-center justify-center rounded-full bg-orange-soft">
        <Icon name="clock" color="orange-dark" size={14} strokeWidth={2.6} />
      </View>
      {duration !== null ? (
        <View className="absolute bottom-0 left-0 right-0 items-center">
          <MonoLabel sizeClass="text-[10px] tracking-[1px]">{shortDuration(duration)}</MonoLabel>
        </View>
      ) : null}
    </View>
  );
}

function NewTime({ time }: { time: string }) {
  return <Text className="font-inter-extrabold text-[22px] text-orange-dark">{time}</Text>;
}

function OldTime({ time }: { time: string }) {
  return <Text className="font-inter-semibold text-[14px] text-faded line-through">{time}</Text>;
}

interface DelayedViewProps {
  ticket: TicketData;
  flight: FlightStatus;
  onClose: () => void;
}

export function DelayedView({ ticket, flight, onClose }: DelayedViewProps) {
  const t = useT();
  const lang = useLang();
  const delay = flight.delay_min ?? 0;
  const delayText = shortDuration(delay);
  const duration = minutesBetween(flight.scheduled_dep, flight.scheduled_arr);
  const airline = flightAirline(ticket.airline_iata, flight);

  const top = (
    <>
      <TicketHeaderRow left={`${flightNumber(ticket.flight_iata)} · ${airline}`} right={t("terminalValue", { terminal: flight.terminal ?? "—" })} />
      <View className="mt-2.5 flex-row items-end gap-2.5">
        <AirportCode code={ticket.from} />
        <DelayArc duration={duration} />
        <AirportCode code={ticket.to} />
      </View>
      <View className="mt-2 flex-row justify-between">
        <View>
          <Text className="font-inter text-[13px] text-muted">{t("departsCaption", { city: cityName(ticket.from) })}</Text>
          <View className="mt-0.5 flex-row items-baseline gap-2">
            <NewTime time={timeOf(flight.estimated_dep)} />
            <OldTime time={timeOf(flight.scheduled_dep)} />
          </View>
        </View>
        <View className="items-end">
          <Text className="font-inter text-[13px] text-muted">{t("arrivesCaption", { city: cityName(ticket.to) })}</Text>
          <View className="mt-0.5 flex-row items-baseline gap-2">
            <OldTime time={timeOf(flight.scheduled_arr)} />
            <NewTime time={timeOf(flight.estimated_arr)} />
          </View>
        </View>
      </View>
    </>
  );

  const bottom = (
    <View className="gap-2.5 px-5 pb-4 pt-3.5">
      <View className="flex-row items-center justify-between">
        <View>
          <TicketFieldLabel title={t("gate")} />
          <GateBox gate={flight.gate ?? "—"} />
        </View>
        <View>
          <TicketFieldLabel title={t("boarding")} />
          <Text className="mt-1 font-inter-extrabold text-[22px] text-orange-dark">{timeOf(flight.boarding_start)}</Text>
        </View>
        <View className="items-end">
          <TicketFieldLabel title={t("seat")} />
          <Text className="mt-1 font-inter-extrabold text-[22px] text-ink">{ticket.seat ?? "—"}</Text>
        </View>
      </View>
      {delay >= LONG_DELAY_MIN ? (
        <View className="flex-row items-start gap-2.5 rounded-[14px] bg-orange-soft px-3 py-2.5">
          <Icon name="coffee" color="orange-ink" size={18} strokeWidth={2.2} />
          <Text className="flex-1 font-inter text-[13px] leading-[18px] text-orange-ink">
            {t("longDelayStart", { airline })} <Text className="font-inter-bold">{t("longDelayVoucher")}</Text>
            {t("longDelayMiddle")} <Text className="font-inter-bold">€400</Text>.
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <View>
      <DisruptionBanner kind="delayed" title={t("delayedBy", { delay: delayText })} subtitle={t("delayedBannerHint", { time: timeOf(flight.estimated_dep) })} />
      <FadeInUp index={2} className="mt-[14px]">
        <FlightHeader label={t("myFlightLabel", { day: dayLabel(ticket.date, lang) })} title={t("toCity", { city: cityName(ticket.to) })} status="delayed" onClose={onClose} />
      </FadeInUp>
      <FadeInUp index={3} className="mt-4">
        <Ticket top={top} bottom={bottom} />
      </FadeInUp>
      <FadeInUp index={4}>
        <SourceLine source={flight.source} updatedAt={flight.updated_at} suffix="EU261" />
      </FadeInUp>
      <FadeInUp index={5} className="mt-5">
        <Button variant="ink" title={t("useExtraTime", { delay: delayText })} icon="compass" onPress={() => router.navigate("/next")} />
      </FadeInUp>
    </View>
  );
}

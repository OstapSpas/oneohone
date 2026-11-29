import { router } from "expo-router";
import { useEffect, useState } from "react";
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
import { getRights } from "@/api";
import { getDelayRights, isOtherDay, type DelayRights } from "@/delayRights";
import { flightAirline, cityName, dayLabel, flightNumber, minutesBetween, shortDuration, timeOf } from "@/format";
import type { FlightStatus, RightsResponse, Ticket as TicketData } from "@/types";
import { useLang, useT } from "@/i18n/useT";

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

function NewDay({ day }: { day: string }) {
  if (!day) {
    return null;
  }
  return <Text className="font-inter-bold text-[12px] text-orange-dark">{day}</Text>;
}

function OldTime({ time }: { time: string }) {
  return <Text className="font-inter-semibold text-[14px] text-faded line-through">{time}</Text>;
}

function flightDuration(flight: FlightStatus): number | null {
  const estimated = minutesBetween(flight.estimated_dep, flight.estimated_arr);
  if (estimated !== null) {
    return estimated;
  }
  return minutesBetween(flight.scheduled_dep, flight.scheduled_arr);
}

function useRights(ticket: TicketData): RightsResponse | null {
  const [rights, setRights] = useState<RightsResponse | null>(null);
  useEffect(() => {
    getRights(ticket.flight_iata, ticket)
      .then(setRights)
      .catch(() => setRights(null));
  }, [ticket]);
  return rights;
}

function RightLine({ text }: { text: string }) {
  return <Text className="font-inter text-[13px] leading-[18px] text-orange-ink">{`• ${text}`}</Text>;
}

interface RightsBoxProps {
  rights: DelayRights;
  airline: string;
}

function RightsBox({ rights, airline }: RightsBoxProps) {
  const t = useT();
  const lines: string[] = [];
  if (rights.mealsDue) {
    lines.push(t("rightMeals", { airline }));
  } else {
    lines.push(t("rightMealsFrom", { hours: rights.careHours }));
  }
  if (rights.hotelDue) {
    lines.push(t("rightHotel"));
  }
  if (rights.compensation) {
    lines.push(t("rightCompensation", { amount: rights.compensation }));
  }
  if (rights.refundDue) {
    lines.push(t("rightRefund"));
  }
  return (
    <View className="flex-row items-start gap-2.5 rounded-[14px] bg-orange-soft px-3 py-2.5">
      <Icon name="coffee" color="orange-ink" size={18} strokeWidth={2.2} />
      <View className="flex-1 gap-1">
        {lines.map((line) => (
          <RightLine key={line} text={line} />
        ))}
      </View>
    </View>
  );
}

interface DelayedViewProps {
  ticket: TicketData;
  flight: FlightStatus;
  onClose: () => void;
}

export function DelayedView({ ticket, flight, onClose }: DelayedViewProps) {
  const t = useT();
  const lang = useLang();
  const backendRights = useRights(ticket);
  const rights = getDelayRights(flight, backendRights);
  const delayText = shortDuration(rights.delayMin);
  const duration = flightDuration(flight);
  const airline = flightAirline(ticket, flight);

  function dayIfMoved(isoDate: string | null | undefined, referenceIsoDate: string | null | undefined): string {
    if (!isoDate || !isOtherDay(isoDate, referenceIsoDate)) {
      return "";
    }
    return dayLabel(isoDate, lang);
  }

  const departureDay = dayIfMoved(flight.estimated_dep, flight.scheduled_dep);
  const arrivalDay = dayIfMoved(flight.estimated_arr, flight.scheduled_arr);
  const boardingDay = dayIfMoved(flight.boarding_start, flight.scheduled_dep);
  const departureTime = timeOf(flight.estimated_dep);
  const bannerTime = departureDay ? `${departureDay} ${departureTime}` : departureTime;

  function onMainPress() {
    if (rights.shortDelay) {
      router.navigate("/next");
    } else {
      router.push("/disruption");
    }
  }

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
            <NewTime time={departureTime} />
            <OldTime time={timeOf(flight.scheduled_dep)} />
          </View>
          <NewDay day={departureDay} />
        </View>
        <View className="items-end">
          <Text className="font-inter text-[13px] text-muted">{t("arrivesCaption", { city: cityName(ticket.to) })}</Text>
          <View className="mt-0.5 flex-row items-baseline gap-2">
            <OldTime time={timeOf(flight.scheduled_arr)} />
            <NewTime time={timeOf(flight.estimated_arr)} />
          </View>
          <NewDay day={arrivalDay} />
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
          <NewDay day={boardingDay} />
        </View>
        <View className="items-end">
          <TicketFieldLabel title={t("seat")} />
          <Text className="mt-1 font-inter-extrabold text-[22px] text-ink">{ticket.seat ?? "—"}</Text>
        </View>
      </View>
      <RightsBox rights={rights} airline={airline} />
    </View>
  );

  return (
    <View>
      <DisruptionBanner kind="delayed" title={t("delayedBy", { delay: delayText })} subtitle={t("delayedBannerHint", { time: bannerTime })} />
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
        <Button
          variant="ink"
          title={rights.shortDelay ? t("useExtraTime", { delay: delayText }) : t("seeMyRights")}
          icon={rights.shortDelay ? "compass" : "shieldAlert"}
          onPress={onMainPress}
        />
      </FadeInUp>
    </View>
  );
}

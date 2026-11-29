import { router, useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Linking, Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  busTrip,
  clockPlusMinutes,
  formatHuf,
  kmFromDepartureAirport,
  leaveByTime,
  minutesUntilClock,
  stopName,
  taxiTrip,
  travelMinutes,
  walkMinutes,
  walkingDirectionsUrl,
  type BusTrip,
  type TaxiTrip,
} from "@/airportTrip";
import { USE_NATIVE_DRIVER } from "@/animation";
import colors from "@/colors";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DashedLine } from "@/components/DashedLine";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon, type IconColor, type IconName } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Ping } from "@/components/Ping";
import { SourceLine } from "@/components/SourceLine";
import { flightNumber, timeOf } from "@/format";
import { askLocationPermission } from "@/location";
import { useStore } from "@/store";
import { useArrivalCheck } from "@/useArrivalCheck";
import { useNow } from "@/useNow";
import { useTransit } from "@/useTransit";
import { useT } from "@/i18n/useT";

type TripChoice = "bus" | "bolt";

const CAR_SIZE = 22;
const CAR_TRIP_MS = 2600;

interface OptionCardProps {
  selected: boolean;
  icon: IconName;
  iconColor: IconColor;
  iconBoxClass: string;
  badge: string;
  badgeClass: string;
  badgeTextClass: string;
  title: string;
  summary: string;
  onPress: () => void;
}

function OptionCard({ selected, icon, iconColor, iconBoxClass, badge, badgeClass, badgeTextClass, title, summary, onPress }: OptionCardProps) {
  const borderClass = selected ? "border-blue" : "border-line";
  const shadowClass = selected ? "bg-blue-light" : "bg-line";
  return (
    <View className="mb-1 flex-1">
      <View className={`absolute bottom-[-4px] left-0 right-0 top-1 rounded-[20px] ${shadowClass}`} />
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        className={`rounded-[20px] border-2 bg-card p-3.5 active:scale-[0.98] ${borderClass}`}
      >
        <View className="flex-row items-start justify-between">
          <View className={`h-10 w-10 items-center justify-center rounded-xl ${iconBoxClass}`}>
            <Icon name={icon} color={iconColor} size={22} />
          </View>
          <View className={`rounded-lg px-[7px] py-[3px] ${badgeClass}`}>
            <MonoLabel sizeClass="text-[9px] tracking-[0.8px]" colorClass={badgeTextClass}>
              {badge}
            </MonoLabel>
          </View>
        </View>
        <Text className="mt-2.5 font-inter-extrabold text-[16px] text-ink">{title}</Text>
        <Text className="mt-0.5 font-inter text-[13px] text-text2">{summary}</Text>
      </Pressable>
    </View>
  );
}

interface TimelineStepProps {
  title: string;
  hint: string;
  dot: "walk" | "bus" | "terminal";
  isLast?: boolean;
}

function TimelineDot({ dot }: { dot: TimelineStepProps["dot"] }) {
  if (dot === "walk") {
    return <View className="h-5 w-5 rounded-full border-[3px] border-blue-light bg-card" />;
  }
  if (dot === "bus") {
    return (
      <View className="h-6 w-6 items-center justify-center rounded-full bg-blue">
        <View className="h-5 w-5 rounded-full border-[3px] border-card bg-blue" />
      </View>
    );
  }
  return <View className="h-5 w-5 rounded-md bg-gate" />;
}

function TimelineStep({ title, hint, dot, isLast = false }: TimelineStepProps) {
  return (
    <View className={`flex-row gap-3 ${isLast ? "" : "pb-3.5"}`}>
      <View className="w-6 items-center pt-0.5">
        <TimelineDot dot={dot} />
      </View>
      <View className="flex-1">
        <Text className="font-inter-bold text-[14px] text-ink">{title}</Text>
        <Text className="font-inter text-[12.5px] text-muted">{hint}</Text>
      </View>
    </View>
  );
}

interface BusDetailsProps {
  bus: BusTrip;
  terminal: string;
  timeZone: string | null;
  updatedAt: string;
}

function BusDetails({ bus, terminal, timeZone, updatedAt }: BusDetailsProps) {
  const t = useT();
  const now = useNow();
  const stop = stopName(bus.stop.name);
  const arrival = clockPlusMinutes(bus.departures[0], bus.durationMin);

  return (
    <Card>
      <MonoLabel>{t("nextBusesAt", { stop })}</MonoLabel>
      <View className="mt-2.5 flex-row gap-2">
        {bus.departures.map((departure, index) => {
          const first = index === 0;
          return (
            <View key={departure} className={`flex-1 rounded-[14px] px-3 py-2.5 ${first ? "bg-blue" : "bg-bg"}`}>
              <Text className={`font-inter-extrabold text-[20px] ${first ? "text-white" : "text-ink"}`}>{departure}</Text>
              <Text className={`font-inter text-[12px] ${first ? "text-white/85" : "text-muted"}`}>
                {t("inMinutes", { minutes: minutesUntilClock(departure, timeZone, now) })}
              </Text>
            </View>
          );
        })}
      </View>

      <View className="relative mt-4">
        <View className="absolute bottom-3 left-[10.5px] top-2.5 w-[3px] overflow-hidden rounded-full">
          <View className="h-[22%] bg-blue-light" />
          <View className="flex-1 bg-blue" />
        </View>
        <TimelineStep dot="walk" title={t("walkToStop", { minutes: walkMinutes(bus.stop.distance_km) })} hint={stop} />
        <TimelineStep dot="bus" title={t("busStep", { minutes: bus.durationMin })} hint={t("busStepHint")} />
        <TimelineStep dot="terminal" title={t("terminalArrive", { terminal, time: arrival })} hint={t("terminalArriveHint")} isLast />
      </View>

      <View className="mt-3.5 flex-row items-start gap-2.5 rounded-[14px] bg-blue-soft px-3 py-2.5">
        <Icon name="card" color="blue-dark" size={18} strokeWidth={2.2} />
        <Text className="flex-1 font-inter text-[13px] leading-[18px] text-blue-dark">
          <Text className="font-inter-bold">{`${formatHuf(bus.priceHuf)} HUF`}</Text> {t("busPayRest")}
        </Text>
      </View>
      <SourceLine source="BKK GTFS" updatedAt={updatedAt} />
    </Card>
  );
}

function CarLine() {
  const progress = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(progress, { toValue: 1, duration: CAR_TRIP_MS, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
    );
    animation.start();
    return () => animation.stop();
  }, [progress]);

  function handleLayout(event: LayoutChangeEvent) {
    setWidth(event.nativeEvent.layout.width);
  }

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, width - CAR_SIZE)] });

  return (
    <View className="mt-3.5 h-[30px] justify-center" onLayout={handleLayout}>
      <DashedLine colorClass="bg-dash" />
      <Animated.View
        className="absolute top-1 h-[22px] w-[22px] items-center justify-center rounded-full bg-green"
        style={{ transform: [{ translateX }] }}
      >
        <Icon name="car" color="white" size={13} strokeWidth={2.6} />
      </Animated.View>
    </View>
  );
}

interface BoltDetailsProps {
  taxi: TaxiTrip;
  fromLabel: string;
  terminal: string;
  leaveBy: string | null;
}

function BoltDetails({ taxi, fromLabel, terminal, leaveBy }: BoltDetailsProps) {
  const t = useT();
  return (
    <Card>
      <MonoLabel>{t("rideToTerminal")}</MonoLabel>
      <CarLine />
      <View className="flex-row justify-between">
        <Text className="font-inter text-[13px] text-muted">{fromLabel}</Text>
        <Text className="font-inter text-[13px] text-muted">{terminal}</Text>
      </View>
      <View className="mt-3.5 flex-row gap-2">
        <View className="flex-1 rounded-[14px] bg-bg px-3 py-2.5">
          <MonoLabel sizeClass="text-[9.5px] tracking-[1px]">{t("rideTime")}</MonoLabel>
          <Text className="mt-0.5 font-inter-extrabold text-[18px] text-ink">{taxi.durationMin ? t("aboutMinutes", { minutes: taxi.durationMin }) : "—"}</Text>
        </View>
        <View className="flex-1 rounded-[14px] bg-bg px-3 py-2.5">
          <MonoLabel sizeClass="text-[9.5px] tracking-[1px]">{t("ridePrice")}</MonoLabel>
          <Text className="mt-0.5 font-inter-extrabold text-[18px] text-ink">{t("inBolt")}</Text>
        </View>
      </View>
      <Text className="mt-3 font-inter text-[13px] leading-[18px] text-text2">
        {leaveBy ? <Text className="font-inter-bold text-ink">{`${t("leaveByTime", { time: leaveBy })}. `}</Text> : null}
        {t("boltTrafficNote")}
      </Text>
    </Card>
  );
}

export default function ToAirportScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const nearestAirport = useStore((state) => state.nearestAirport);
  const userPosition = useStore((state) => state.userPosition);
  const detectAirport = useStore((state) => state.detectAirport);
  const atAirport = useStore((state) => state.atAirport);
  const focused = useIsFocused();
  const { transit, loading } = useTransit();
  const [choice, setChoice] = useState<TripChoice>("bus");
  const locationAsked = useRef(false);
  const wasAtAirport = useRef(atAirport);

  useEffect(() => {
    if (userPosition || locationAsked.current) {
      return;
    }
    locationAsked.current = true;
    askLocationPermission().then((granted) => {
      if (granted) {
        detectAirport();
      }
    });
  }, [userPosition, detectAirport]);

  useArrivalCheck(focused);

  useEffect(() => {
    const justArrived = atAirport && !wasAtAirport.current;
    wasAtAirport.current = atAirport;
    if (focused && justArrived) {
      router.navigate("/flight");
    }
  }, [focused, atAirport]);

  if (!ticket) {
    return null;
  }

  const bus = busTrip(transit);
  const taxi = taxiTrip(transit);
  const selected: TripChoice = bus ? choice : "bolt";
  const leaveBy = leaveByTime(flight, travelMinutes(bus, taxi));
  const km = kmFromDepartureAirport(nearestAirport, ticket.from);
  const terminalCode = flight?.terminal ?? "";
  const terminalText = terminalCode ? t("terminalValue", { terminal: terminalCode }) : t("stepToAirport");
  const timeZone = nearestAirport ? nearestAirport.timeZone : null;

  const headerParts = [t("departsHeader", { flight: flightNumber(ticket.flight_iata), time: timeOf(flight?.estimated_dep ?? flight?.scheduled_dep) })];
  if (terminalCode) {
    headerParts.push(t("terminalShort", { terminal: terminalCode }));
  }

  let nearText = "";
  if (bus && km !== null) {
    nearText = t("youAreNear", { place: stopName(bus.stop.name), km: Math.round(km) });
  } else if (km !== null) {
    nearText = t("kmFromAirport", { km: Math.round(km) });
  }

  function goBack() {
    router.navigate("/flight");
  }

  function openWalkingRoute(stop: BusTrip["stop"]) {
    Linking.openURL(walkingDirectionsUrl(stop.lat, stop.lon));
  }

  let note = "";
  if (!loading && !bus) {
    note = userPosition ? t("noBusData") : t("noLocationBus");
  }

  return (
    <ScrollView className="flex-1 bg-bg" contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 24 }}>
      <View className="gap-3.5 px-5">
        <FadeInUp index={0} className="flex-row items-center gap-2.5">
          <Pressable
            onPress={goBack}
            accessibilityLabel={t("back")}
            className="h-10 w-10 items-center justify-center rounded-full border border-line bg-card active:bg-field"
          >
            <Icon name="back" size={18} strokeWidth={2.4} />
          </Pressable>
          <MonoLabel sizeClass="text-[11px] tracking-[1.2px]" className="flex-1">
            {headerParts.join(" · ")}
          </MonoLabel>
        </FadeInUp>

        <FadeInUp index={1}>
          {nearText ? (
            <View className="flex-row items-center gap-[7px]">
              <View className="h-2 w-2">
                <Ping className="bg-green" />
                <View className="h-2 w-2 rounded-full bg-green" />
              </View>
              <MonoLabel sizeClass="text-[11px] tracking-[1.2px]" colorClass="text-green-dark" className="flex-1">
                {nearText}
              </MonoLabel>
            </View>
          ) : null}
          <Text className="mt-2 font-inter-extrabold text-[30px] leading-[33px] tracking-[-0.8px] text-ink">{t("getToAirport")}</Text>
          {leaveBy ? (
            <Text className="mt-1.5 font-inter text-[15px] leading-[21px] text-text2">
              {t("leaveByStart")} <Text className="font-inter-bold text-ink">{leaveBy}</Text> {t("leaveByEnd")}
            </Text>
          ) : null}
        </FadeInUp>

        <FadeInUp index={2}>
          {loading ? (
            <ActivityIndicator className="my-4" color={colors.blue} />
          ) : (
            <View className="flex-row gap-2.5">
              {bus ? (
                <OptionCard
                  selected={selected === "bus"}
                  icon="bus"
                  iconColor="blue"
                  iconBoxClass="bg-blue-soft"
                  badge={t("badgeBest")}
                  badgeClass="bg-green-soft"
                  badgeTextClass="text-green-dark"
                  title={t("busOptionTitle")}
                  summary={t("busSummary", { minutes: bus.durationMin, price: formatHuf(bus.priceHuf) })}
                  onPress={() => setChoice("bus")}
                />
              ) : null}
              <OptionCard
                selected={selected === "bolt"}
                icon="car"
                iconColor="green-dark"
                iconBoxClass="bg-green-soft"
                badge={t("badgeFastest")}
                badgeClass="bg-bg"
                badgeTextClass="text-text2"
                title={t("rideWithBolt")}
                summary={taxi.durationMin ? t("boltSummary", { minutes: taxi.durationMin }) : t("boltSummaryNoTime")}
                onPress={() => setChoice("bolt")}
              />
            </View>
          )}
          {note ? (
            <View className="mt-3 flex-row gap-1.5">
              <View className="mt-[2px]">
                <Icon name="info" color="muted" size={13} strokeWidth={2.2} />
              </View>
              <Text className="flex-1 font-inter text-[12.5px] leading-[17px] text-muted">{note}</Text>
            </View>
          ) : null}
        </FadeInUp>

        {!loading && bus && selected === "bus" ? (
          <>
            <FadeInUp index={3}>
              <BusDetails bus={bus} terminal={terminalText} timeZone={timeZone} updatedAt={transit ? transit.updated_at : ""} />
            </FadeInUp>
            <View className="mt-1">
              <Button variant="blue" title={t("walkMeToStop")} icon="navigate" onPress={() => openWalkingRoute(bus.stop)} />
            </View>
          </>
        ) : null}

        {!loading && selected === "bolt" ? (
          <>
            <FadeInUp index={3}>
              <BoltDetails
                taxi={taxi}
                fromLabel={bus ? stopName(bus.stop.name) : t("yourPosition")}
                terminal={terminalText}
                leaveBy={leaveByTime(flight, taxi.durationMin)}
              />
            </FadeInUp>
            <View className="mt-1">
              <Button variant="white" title={t("openBolt")} onPress={() => Linking.openURL(taxi.url)} />
            </View>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

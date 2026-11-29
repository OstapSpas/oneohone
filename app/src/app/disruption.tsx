import { Redirect, router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getHotels, getRights } from "@/api";
import { airlineWebsite } from "@/airlineWebsite";
import { EASE_BOUNCE, USE_NATIVE_DRIVER } from "@/animation";
import colors from "@/colors";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfidenceLine } from "@/components/ConfidenceLine";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon, type IconColor, type IconName } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { SourceChip } from "@/components/SourceChip";
import { flightAirline, cityName, flightNumber, kilometers, minutesAgo, shortDate, shortDuration, timeOf } from "@/format";
import { getDelayRights, type DelayRights } from "@/delayRights";
import { getFlightState } from "@/flightState";
import { openAirlineDesk, openMap } from "@/navigation";
import { useStore } from "@/store";
import { useAskAboutRights } from "@/useAskAboutRights";
import type { FlightStatus, Hotel, RightsResponse, Ticket } from "@/types";
import type { TextKey } from "@/i18n/translate";
import { useLang, useT, type TFunction } from "@/i18n/useT";

const ASSISTANCE_DESK_PLACE = "prm_sky";

interface ChecklistStep {
  id: string;
  title: string;
  hint: string;
}

type CareKind = "meals" | "hotel" | "transfer" | "calls";

interface CareItem {
  kind: CareKind;
  label: TextKey;
  icon: IconName;
  color: IconColor;
  boxClass: string;
}

const CARE_ITEMS: CareItem[] = [
  { kind: "meals", label: "careMeals", icon: "coffee", color: "peach", boxClass: "bg-peach-soft" },
  { kind: "hotel", label: "careHotel", icon: "bed", color: "purple", boxClass: "bg-purple-soft" },
  { kind: "transfer", label: "careTransfer", icon: "bus", color: "sand", boxClass: "bg-sand-soft" },
  { kind: "calls", label: "careCalls", icon: "phone", color: "green-dark", boxClass: "bg-green-soft" },
];

function visibleCareItems(delayRights: DelayRights | null): CareItem[] {
  if (!delayRights) {
    return CARE_ITEMS;
  }
  return CARE_ITEMS.filter((item) => {
    if (item.kind === "hotel" || item.kind === "transfer") {
      return delayRights.hotelDue;
    }
    return delayRights.mealsDue;
  });
}

function checklistSteps(ticket: Ticket, flight: FlightStatus | null, delayRights: DelayRights | null, t: TFunction): ChecklistStep[] {
  const airline = flightAirline(ticket, flight);
  const terminal = flight?.terminal ?? "";
  const deskHint = terminal ? t("stepDeskHint", { terminal }) : t("stepDeskHintNoTerminal");
  const deskStep = { id: "desk", title: t("stepDesk", { airline }), hint: deskHint };
  if (!delayRights) {
    return [
      deskStep,
      { id: "choose", title: t("stepChoose"), hint: t("stepChooseHint") },
      { id: "receipts", title: t("stepReceipts"), hint: t("stepReceiptsHintCancelled") },
    ];
  }
  const steps: ChecklistStep[] = [];
  if (delayRights.nextDay) {
    steps.push(deskStep);
  } else {
    steps.push({ id: "gate", title: t("stepStayNearGate", { gate: flight?.gate ?? "" }).trim(), hint: t("stepStayNearGateHint") });
  }
  if (delayRights.mealsDue) {
    steps.push({ id: "voucher", title: t("stepVoucher", { airline }), hint: t("stepVoucherHint", { hours: delayRights.careHours }) });
  }
  if (delayRights.hotelDue) {
    steps.push({ id: "hotel", title: t("stepHotel", { airline }), hint: t("stepHotelHint") });
  }
  steps.push({ id: "receipts", title: t("stepReceipts"), hint: t("stepReceiptsHintDelayed") });
  return steps;
}

function statusLabel(flight: FlightStatus | null, t: TFunction): string {
  if (getFlightState(flight, null) === "cancelled") {
    return t("flightCancelled");
  }
  return t("flightDelayed", { delay: shortDuration(flight?.delay_min ?? 0) });
}

function introText(ticket: Ticket, flight: FlightStatus | null, t: TFunction): string {
  const airline = flightAirline(ticket, flight);
  const departure = timeOf(flight?.scheduled_dep);
  const destination = cityName(ticket.to);
  if (getFlightState(flight, null) === "cancelled") {
    return t("introCancelled", { airline, time: departure, city: destination });
  }
  const delay = shortDuration(flight?.delay_min ?? 0);
  return t("introDelayed", { airline, time: departure, city: destination, delay });
}

interface ChecklistRowProps {
  step: ChecklistStep;
  done: boolean;
  onToggle: () => void;
}

function ChecklistRow({ step, done, onToggle }: ChecklistRowProps) {
  const rowClass = done ? "bg-green-wash border-green-line" : "bg-field border-field";
  const boxClass = done ? "bg-green" : "border-2 border-handle bg-card";
  const titleClass = done ? "text-muted line-through" : "text-ink";
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      className={`flex-row items-center gap-3 rounded-2xl border p-3 active:scale-[0.97] ${rowClass}`}
    >
      <View className={`h-[26px] w-[26px] items-center justify-center rounded-[9px] ${boxClass}`}>
        {done ? <Icon name="check" color="white" size={14} strokeWidth={3.2} /> : null}
      </View>
      <View className="flex-1">
        <Text className={`font-inter-bold text-[15px] ${titleClass}`}>{step.title}</Text>
        <Text className="mt-0.5 font-inter text-[12.5px] text-muted">{step.hint}</Text>
      </View>
    </Pressable>
  );
}

function PopInAmount({ amount }: { amount: number }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 600, delay: 600, easing: EASE_BOUNCE, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }, [progress]);

  const scale = progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.7, 1.06, 1] });

  return (
    <Animated.View className="self-start" style={{ opacity: progress, transform: [{ scale }] }}>
      <Text className="font-inter-extrabold text-[46px] leading-[51px] tracking-[-1.5px] text-blue-dark">€{amount}</Text>
    </Animated.View>
  );
}

function CareTile({ item }: { item: CareItem }) {
  const t = useT();
  return (
    <View className="w-[48.5%] flex-row items-center gap-2 rounded-[14px] bg-field p-2.5">
      <View className={`h-7 w-7 items-center justify-center rounded-[9px] ${item.boxClass}`}>
        <Icon name={item.icon} color={item.color} size={15} strokeWidth={2.2} />
      </View>
      <Text className="flex-1 font-inter-semibold text-[13px] text-ink">{t(item.label)}</Text>
    </View>
  );
}

interface RightsCardProps {
  rights: RightsResponse | null;
  loading: boolean;
  flight: FlightStatus | null;
  delayRights: DelayRights | null;
  compensation: number | null;
}

function RightsCard({ rights, loading, flight, delayRights, compensation }: RightsCardProps) {
  const t = useT();
  const cancelled = getFlightState(flight, null) === "cancelled";
  const careItems = visibleCareItems(delayRights);
  const weatherText = compensation ? t("weatherWarning", { amount: compensation }) : t("weatherWarningNoAmount");
  const distance = flight?.distance_km ? t("distanceInEu", { km: kilometers(flight.distance_km) }) : "";

  return (
    <Card>
      <MonoLabel>{t("yourRights")}</MonoLabel>
      {loading ? <ActivityIndicator className="my-4" color={colors.blue} /> : null}
      {!loading && !rights ? (
        <Text className="mt-3 font-inter text-[14px] text-muted">{t("rightsLoadError")}</Text>
      ) : null}
      {rights ? (
        <>
          {compensation ? (
            <View className="mt-3 rounded-[18px] bg-blue-soft p-4">
              <Text className="font-inter text-[14px] text-blue-dark">{delayRights ? t("entitledToDelay") : t("entitledTo")}</Text>
              <PopInAmount amount={compensation} />
              <MonoLabel colorClass="text-blue" sizeClass="text-[10px] tracking-[1px]" className="mt-1">
                {`EU 261/2004 · Art. 7${distance}`}
              </MonoLabel>
            </View>
          ) : (
            <Text className="mt-3 font-inter text-[14px] leading-5 text-ink">{rights.summary}</Text>
          )}

          <Text className="mt-3.5 font-inter-bold text-[14px] text-ink">
            {t("freeRightNow")} <Text className="font-mono text-[10px] tracking-[1px] text-muted">· ART. 9</Text>
          </Text>
          {careItems.length > 0 ? (
            <View className="mt-2 flex-row flex-wrap justify-between gap-y-2">
              {careItems.map((item) => (
                <CareTile key={item.label} item={item} />
              ))}
            </View>
          ) : (
            <Text className="mt-1 font-inter text-[13px] text-muted">{t("rightMealsFrom", { hours: delayRights?.careHours ?? 2 })}</Text>
          )}

          {delayRights && delayRights.refundDue ? (
            <Text className="mt-3 font-inter text-[14px] leading-5 text-ink">
              {t("rightRefund")} <Text className="font-mono text-[10px] tracking-[1px] text-muted">· ART. 8</Text>
            </Text>
          ) : null}

          {cancelled ? (
            <Text className="mt-3 font-inter text-[14px] leading-5 text-ink">
              {t("yourChoice")} <Text className="font-inter-bold">{t("newFlight")}</Text> {t("or").toLowerCase()}{" "}
              <Text className="font-inter-bold">{t("fullRefund")}</Text>{" "}
              <Text className="font-mono text-[10px] tracking-[1px] text-muted">· ART. 8</Text>
            </Text>
          ) : null}
          {cancelled ? (
            <View className="mt-1.5 flex-row gap-1.5">
              <View className="mt-[2px]">
                <Icon name="info" color="blue" size={13} strokeWidth={2.2} />
              </View>
              <Text className="flex-1 font-inter text-[12.5px] leading-[17px] text-muted">{t("choiceCareNote")}</Text>
            </View>
          ) : null}

          <View className="mt-3 flex-row gap-2 rounded-[14px] bg-orange-soft px-3 py-2.5">
            <Icon name="info" color="orange-ink" size={16} strokeWidth={2.2} />
            <Text className="flex-1 font-inter text-[13px] leading-[18px] text-orange-ink">
              {weatherText}
            </Text>
          </View>

          <View className="mt-3 flex-row flex-wrap items-center gap-1.5">
            <View className="mr-1">
              <ConfidenceLine confidence="medium" text={t("confidenceCauseUnknown")} />
            </View>
            {rights.sources.map((source) => (
              <SourceChip key={source.title} source={source} />
            ))}
          </View>
        </>
      ) : null}
    </Card>
  );
}

function WheelchairCard() {
  const t = useT();
  return (
    <Card>
      <MonoLabel colorClass="text-purple">{t("becauseWheelchair")}</MonoLabel>
      <View className="mt-3 flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-[14px] bg-purple-soft">
          <Icon name="wheelchair" color="purple" size={22} />
        </View>
        <View className="flex-1">
          <Text className="font-inter-bold text-[15px] text-ink">{t("freeAssistanceDesk")}</Text>
          <Text className="font-inter text-[13px] text-muted">{t("staffHelp")}</Text>
        </View>
      </View>
      <MonoLabel sizeClass="text-[10px] tracking-[1px]" className="mt-2">
        {t("prmRegulation")}
      </MonoLabel>
      <View className="mt-3">
        <Button
          variant="soft"
          title={t("routeToAssistanceDesk")}
          width="full"
          height={44}
          radius={14}
          fontSize={14}
          oneLayer
          onPress={() => openMap({ type: "place", id: ASSISTANCE_DESK_PLACE })}
        />
      </View>
    </Card>
  );
}

function HotelRow({ hotel, showHint, isLast }: { hotel: Hotel; showHint: boolean; isLast: boolean }) {
  const t = useT();
  function openHotel() {
    if (hotel.url) {
      WebBrowser.openBrowserAsync(hotel.url);
    }
  }
  return (
    <Pressable onPress={openHotel} className={`flex-row items-center justify-between py-3 ${isLast ? "" : "border-b border-field"}`}>
      <View className="flex-1 pr-3">
        <Text className="font-inter-bold text-[15px] text-ink">{hotel.name}</Text>
        {showHint ? <Text className="font-inter text-[12.5px] text-muted">{t("askAirlineToBook")}</Text> : null}
      </View>
      <Text className="font-mono text-[11px] text-ink">{hotel.distance_km.toFixed(1)} KM</Text>
    </Pressable>
  );
}

export default function DisruptionScreen() {
  const t = useT();
  const lang = useLang();
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const refreshFlight = useStore((state) => state.refreshFlight);
  const askAboutRights = useAskAboutRights();

  const [rights, setRights] = useState<RightsResponse | null>(null);
  const [rightsLoading, setRightsLoading] = useState(true);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [done, setDone] = useState<Record<string, boolean>>({});

  const flightIata = ticket?.flight_iata ?? "";
  const flightLoaded = flight !== null;
  const accessible = needs.includes("wheelchair");

  useEffect(() => {
    if (!flightLoaded) {
      refreshFlight();
    }
  }, [flightLoaded, refreshFlight]);

  useEffect(() => {
    if (!flightIata) {
      return;
    }
    setRightsLoading(true);
    getRights(flightIata, ticket, lang)
      .then(setRights)
      .catch(() => setRights(null))
      .finally(() => setRightsLoading(false));
    getHotels()
      .then(setHotels)
      .catch(() => setHotels([]));
  }, [flightIata, ticket, lang]);

  if (!ticket) {
    return <Redirect href="/" />;
  }

  function toggleStep(id: string) {
    setDone({ ...done, [id]: !done[id] });
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/flight");
    }
  }

  const cancelled = getFlightState(flight, null) === "cancelled";
  const delayRights = flight && !cancelled ? getDelayRights(flight, rights) : null;
  const steps = checklistSteps(ticket, flight, delayRights, t);
  const doneCount = steps.filter((step) => done[step.id]).length;
  const airline = flightAirline(ticket, flight);
  const deskText = t("routeToDesk", { airline });
  const websiteUrl = airlineWebsite(ticket);
  const compensation = delayRights ? delayRights.compensation : rights?.compensation_eur ?? null;

  return (
    <ScrollView className="flex-1 bg-bg" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 34 }}>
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
            {`${flightNumber(ticket.flight_iata)} · ${ticket.from} → ${ticket.to} · ${shortDate(ticket.date, lang)}`}
          </MonoLabel>
        </FadeInUp>

        <FadeInUp index={1} className="px-0.5 pb-0.5 pt-1">
          <View className="flex-row items-center gap-[7px]">
            <View className={`h-2 w-2 rounded-full ${cancelled ? "bg-red" : "bg-orange"}`} />
            <MonoLabel colorClass={cancelled ? "text-red-text" : "text-orange-dark"}>{statusLabel(flight, t)}</MonoLabel>
          </View>
          <Text className="mt-2 font-inter-extrabold text-[28px] leading-[31px] tracking-[-0.7px] text-ink">
            {t("dontWorry")}
          </Text>
          <Text className="mt-2 font-inter text-[15px] leading-[22px] text-text2">{introText(ticket, flight, t)}</Text>
          {flight ? (
            <MonoLabel sizeClass="text-[10px] tracking-[1px]" className="mt-2">
              {`${t("source")} · ${flight.source} · ${minutesAgo(flight.updated_at, t)}`}
            </MonoLabel>
          ) : null}
        </FadeInUp>

        <FadeInUp index={2}>
          <Card>
            <View className="flex-row justify-between">
              <MonoLabel>{t("doThisNow")}</MonoLabel>
              <MonoLabel colorClass="text-blue">{t("doneCount", { done: doneCount, total: steps.length })}</MonoLabel>
            </View>
            <View className="mt-3 gap-2">
              {steps.map((step) => (
                <ChecklistRow key={step.id} step={step} done={done[step.id] === true} onToggle={() => toggleStep(step.id)} />
              ))}
            </View>
            <View className="mt-3">
              <Button
                variant="soft"
                title={deskText}
                icon="map"
                width="full"
                height={44}
                radius={14}
                fontSize={14}
                oneLayer
                onPress={openAirlineDesk}
              />
            </View>
            {websiteUrl ? (
              <Text
                onPress={() => WebBrowser.openBrowserAsync(websiteUrl)}
                accessibilityRole="link"
                className="mt-2.5 text-center font-inter-semibold text-[13px] text-blue"
              >
                {t("rebookInApp", { airline })}
              </Text>
            ) : null}
          </Card>
        </FadeInUp>

        <FadeInUp index={3}>
          <RightsCard rights={rights} loading={rightsLoading} flight={flight} delayRights={delayRights} compensation={compensation} />
        </FadeInUp>

        {accessible ? (
          <FadeInUp index={4}>
            <WheelchairCard />
          </FadeInUp>
        ) : null}

        {hotels.length > 0 ? (
          <FadeInUp index={5}>
            <Card>
              <MonoLabel>{t("stayOvernight")}</MonoLabel>
              {hotels.map((hotel, index) => (
                <HotelRow key={hotel.name} hotel={hotel} showHint={index === 0} isLast={index === hotels.length - 1} />
              ))}
              <MonoLabel sizeClass="text-[10px] tracking-[1px]" className="mt-1.5">
                {`${t("source")} · OpenStreetMap`}
              </MonoLabel>
            </Card>
          </FadeInUp>
        ) : null}

        <Text onPress={askAboutRights} className="py-1 text-center font-inter-bold text-[14px] text-blue">
          {t("askAboutRights")}
        </Text>

        <View className="mt-1.5">
          <Button
            variant="ink"
            title={compensation ? t("claimAmount", { amount: compensation }) : t("writeComplaint")}
            icon="mail"
            width="full"
            onPress={() => router.push("/complaint")}
          />
        </View>
      </View>
    </ScrollView>
  );
}

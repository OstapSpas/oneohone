import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getHotels, getRights, getRoute } from "@/api";
import { EASE_BOUNCE, USE_NATIVE_DRIVER } from "@/animation";
import colors from "@/colors";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfidenceLine } from "@/components/ConfidenceLine";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon, type IconColor, type IconName } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { SourceChip } from "@/components/SourceChip";
import { airlineName, cityName, flightNumber, kilometers, minutesAgo, shortDate, shortDuration, timeOf } from "@/format";
import { getFlightState } from "@/flightState";
import { useStore } from "@/store";
import type { FlightStatus, Hotel, RightsResponse, Ticket } from "@/types";

const DEFAULT_START_NODE = "skycourt";
const AIRLINE_DESK_PLACE = "info_sky";
const ASSISTANCE_DESK_PLACE = "prm_sky";

interface ChecklistStep {
  id: string;
  title: string;
  hint: string;
}

interface CareItem {
  label: string;
  icon: IconName;
  color: IconColor;
  boxClass: string;
}

const CARE_ITEMS: CareItem[] = [
  { label: "Meals & drinks", icon: "coffee", color: "peach", boxClass: "bg-peach-soft" },
  { label: "Hotel overnight", icon: "bed", color: "purple", boxClass: "bg-purple-soft" },
  { label: "Hotel transfer", icon: "bus", color: "sand", boxClass: "bg-sand-soft" },
  { label: "2 calls or emails", icon: "phone", color: "green-dark", boxClass: "bg-green-soft" },
];

function checklistSteps(ticket: Ticket, flight: FlightStatus | null): ChecklistStep[] {
  const airline = airlineName(ticket.airline_iata);
  if (getFlightState(flight, null) === "cancelled") {
    return [
      { id: "desk", title: `Go to the ${airline} desk`, hint: `Gate area ${flight?.terminal ?? ""} · they rebook or refund`.trim() },
      { id: "choose", title: "Choose: new flight or refund", hint: "It is your choice, not the airline's" },
      { id: "receipts", title: "Keep every receipt", hint: "Food, hotel, taxi — you get it back" },
    ];
  }
  return [
    { id: "gate", title: `Stay near gate ${flight?.gate ?? ""}`.trim(), hint: "Watch the screens — the time can change" },
    { id: "voucher", title: `Ask ${airline} for a meal voucher`, hint: "Free when you wait 2 hours or more" },
    { id: "receipts", title: "Keep every receipt", hint: "Food and drinks — you get it back" },
  ];
}

function statusLabel(flight: FlightStatus | null): string {
  if (getFlightState(flight, null) === "cancelled") {
    return "Flight cancelled";
  }
  return `Flight delayed ${shortDuration(flight?.delay_min ?? 0)}`;
}

function introText(ticket: Ticket, flight: FlightStatus | null): string {
  const airline = airlineName(ticket.airline_iata);
  const departure = timeOf(flight?.scheduled_dep);
  const destination = cityName(ticket.to);
  if (getFlightState(flight, null) === "cancelled") {
    return `${airline} cancelled your ${departure} flight to ${destination}. You have rights, and we'll walk you through them.`;
  }
  const delay = shortDuration(flight?.delay_min ?? 0);
  return `${airline} delayed your ${departure} flight to ${destination} by ${delay}. You have rights, and we'll walk you through them.`;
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
  return (
    <View className="w-[48.5%] flex-row items-center gap-2 rounded-[14px] bg-field p-2.5">
      <View className={`h-7 w-7 items-center justify-center rounded-[9px] ${item.boxClass}`}>
        <Icon name={item.icon} color={item.color} size={15} strokeWidth={2.2} />
      </View>
      <Text className="flex-1 font-inter-semibold text-[13px] text-ink">{item.label}</Text>
    </View>
  );
}

interface RightsCardProps {
  rights: RightsResponse | null;
  loading: boolean;
  flight: FlightStatus | null;
}

function RightsCard({ rights, loading, flight }: RightsCardProps) {
  const cancelled = getFlightState(flight, null) === "cancelled";
  const distance = flight?.distance_km ? ` · ~${kilometers(flight.distance_km)} km in the EU` : "";

  return (
    <Card>
      <MonoLabel>Your rights</MonoLabel>
      {loading ? <ActivityIndicator className="my-4" color={colors.blue} /> : null}
      {!loading && !rights ? (
        <Text className="mt-3 font-inter text-[14px] text-muted">Could not load your rights. Ask at the airline desk.</Text>
      ) : null}
      {rights ? (
        <>
          {rights.compensation_eur ? (
            <View className="mt-3 rounded-[18px] bg-blue-soft p-4">
              <Text className="font-inter text-[14px] text-blue-dark">You may be entitled to</Text>
              <PopInAmount amount={rights.compensation_eur} />
              <MonoLabel colorClass="text-blue" sizeClass="text-[10px] tracking-[1px]" className="mt-1">
                {`EU 261/2004 · Art. 7${distance}`}
              </MonoLabel>
            </View>
          ) : (
            <Text className="mt-3 font-inter text-[14px] leading-5 text-ink">{rights.summary}</Text>
          )}

          <Text className="mt-3.5 font-inter-bold text-[14px] text-ink">
            Free right now <Text className="font-mono text-[10px] tracking-[1px] text-muted">· ART. 9</Text>
          </Text>
          <View className="mt-2 flex-row flex-wrap justify-between gap-y-2">
            {CARE_ITEMS.map((item) => (
              <CareTile key={item.label} item={item} />
            ))}
          </View>

          {cancelled ? (
            <Text className="mt-3 font-inter text-[14px] leading-5 text-ink">
              Your choice: <Text className="font-inter-bold">new flight</Text> or <Text className="font-inter-bold">full refund</Text>{" "}
              <Text className="font-mono text-[10px] tracking-[1px] text-muted">· ART. 8</Text>
            </Text>
          ) : null}

          <View className="mt-3 flex-row gap-2 rounded-[14px] bg-orange-soft px-3 py-2.5">
            <Icon name="info" color="orange-ink" size={16} strokeWidth={2.2} />
            <Text className="flex-1 font-inter text-[13px] leading-[18px] text-orange-ink">
              If the cause was bad weather or a strike, there may be no €{rights.compensation_eur ?? 400} — but the free help above
              still applies.
            </Text>
          </View>

          <View className="mt-3 flex-row flex-wrap items-center gap-1.5">
            <View className="mr-1">
              <ConfidenceLine confidence="medium" text="Medium · cause not known yet" />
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
  return (
    <Card>
      <MonoLabel colorClass="text-purple">Because you use a wheelchair</MonoLabel>
      <View className="mt-3 flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-[14px] bg-purple-soft">
          <Icon name="wheelchair" color="purple" size={22} />
        </View>
        <View className="flex-1">
          <Text className="font-inter-bold text-[15px] text-ink">Free assistance desk</Text>
          <Text className="font-inter text-[13px] text-muted">Staff help with rebooking & transfer</Text>
        </View>
      </View>
      <MonoLabel sizeClass="text-[10px] tracking-[1px]" className="mt-2">
        EU 1107/2006 · Via lift
      </MonoLabel>
      <View className="mt-3">
        <Button
          variant="soft"
          title="Route to assistance desk"
          width="full"
          height={44}
          radius={14}
          fontSize={14}
          oneLayer
          onPress={() => router.navigate({ pathname: "/map", params: { routeTo: ASSISTANCE_DESK_PLACE } })}
        />
      </View>
    </Card>
  );
}

function HotelRow({ hotel, showHint, isLast }: { hotel: Hotel; showHint: boolean; isLast: boolean }) {
  function openHotel() {
    if (hotel.url) {
      WebBrowser.openBrowserAsync(hotel.url);
    }
  }
  return (
    <Pressable onPress={openHotel} className={`flex-row items-center justify-between py-3 ${isLast ? "" : "border-b border-field"}`}>
      <View className="flex-1 pr-3">
        <Text className="font-inter-bold text-[15px] text-ink">{hotel.name}</Text>
        {showHint ? <Text className="font-inter text-[12.5px] text-muted">Ask the airline to book it for you</Text> : null}
      </View>
      <Text className="font-mono text-[11px] text-ink">{hotel.distance_km.toFixed(1)} KM</Text>
    </Pressable>
  );
}

export default function DisruptionScreen() {
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const locationNode = useStore((state) => state.locationNode);
  const refreshFlight = useStore((state) => state.refreshFlight);

  const [rights, setRights] = useState<RightsResponse | null>(null);
  const [rightsLoading, setRightsLoading] = useState(true);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [deskMinutes, setDeskMinutes] = useState<number | null>(null);
  const [done, setDone] = useState<Record<string, boolean>>({});

  const flightIata = ticket?.flight_iata ?? "";
  const flightLoaded = flight !== null;
  const startNode = locationNode ?? DEFAULT_START_NODE;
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
    getRights(flightIata, ticket)
      .then(setRights)
      .catch(() => setRights(null))
      .finally(() => setRightsLoading(false));
    getHotels()
      .then(setHotels)
      .catch(() => setHotels([]));
  }, [flightIata, ticket]);

  useEffect(() => {
    getRoute(startNode, AIRLINE_DESK_PLACE, accessible)
      .then((route) => setDeskMinutes(Math.round(route.minutes)))
      .catch(() => setDeskMinutes(null));
  }, [startNode, accessible]);

  useEffect(() => {
    getRoute(startNode, AIRLINE_DESK_PLACE, accessible)
      .then((route) => setDeskMinutes(Math.round(route.minutes)))
      .catch(() => setDeskMinutes(null));
  }, [startNode, accessible]);

  if (!ticket) {
    return null;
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

  const steps = checklistSteps(ticket, flight);
  const doneCount = steps.filter((step) => done[step.id]).length;
  const cancelled = getFlightState(flight, null) === "cancelled";
  const airline = airlineName(ticket.airline_iata);
  const deskText = deskMinutes === null ? `Route to ${airline} desk` : `Route to ${airline} desk · ${deskMinutes} min`;
  const compensation = rights?.compensation_eur ?? null;

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="gap-3.5 px-5"
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 34 }}
    >
      <FadeInUp index={0} className="flex-row items-center gap-2.5">
        <Pressable
          onPress={goBack}
          accessibilityLabel="Back"
          className="h-10 w-10 items-center justify-center rounded-full border border-line bg-card active:bg-field"
        >
          <Icon name="back" size={18} strokeWidth={2.4} />
        </Pressable>
        <MonoLabel sizeClass="text-[11px] tracking-[1.2px]">
          {`${flightNumber(ticket.flight_iata)} · ${ticket.from} → ${ticket.to} · ${shortDate(ticket.date)}`}
        </MonoLabel>
      </FadeInUp>

      <FadeInUp index={1} className="px-0.5 pb-0.5 pt-1">
        <View className="flex-row items-center gap-[7px]">
          <View className={`h-2 w-2 rounded-full ${cancelled ? "bg-red" : "bg-orange"}`} />
          <MonoLabel colorClass={cancelled ? "text-red-text" : "text-orange-dark"}>{statusLabel(flight)}</MonoLabel>
        </View>
        <Text className="mt-2 font-inter-extrabold text-[28px] leading-[31px] tracking-[-0.7px] text-ink">
          Don't worry — here's what to do
        </Text>
        <Text className="mt-2 font-inter text-[15px] leading-[22px] text-text2">{introText(ticket, flight)}</Text>
        {flight ? (
          <MonoLabel sizeClass="text-[10px] tracking-[1px]" className="mt-2">
            {`Source · ${flight.source} · ${minutesAgo(flight.updated_at)}`}
          </MonoLabel>
        ) : null}
      </FadeInUp>

      <FadeInUp index={2}>
        <Card>
          <View className="flex-row justify-between">
            <MonoLabel>Do this now</MonoLabel>
            <MonoLabel colorClass="text-blue">{`${doneCount} of ${steps.length} done`}</MonoLabel>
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
              onPress={() => router.navigate({ pathname: "/map", params: { routeTo: AIRLINE_DESK_PLACE } })}
            />
          </View>
        </Card>
      </FadeInUp>

      <FadeInUp index={3}>
        <RightsCard rights={rights} loading={rightsLoading} flight={flight} />
      </FadeInUp>

      {accessible ? (
        <FadeInUp index={4}>
          <WheelchairCard />
        </FadeInUp>
      ) : null}

      {hotels.length > 0 ? (
        <FadeInUp index={5}>
          <Card>
            <MonoLabel>If you stay overnight</MonoLabel>
            {hotels.map((hotel, index) => (
              <HotelRow key={hotel.name} hotel={hotel} showHint={index === 0} isLast={index === hotels.length - 1} />
            ))}
            <MonoLabel sizeClass="text-[10px] tracking-[1px]" className="mt-1.5">
              Source · OpenStreetMap
            </MonoLabel>
          </Card>
        </FadeInUp>
      ) : null}

      <Text onPress={() => router.navigate("/assistant")} className="py-1 text-center font-inter-bold text-[14px] text-blue">
        Questions? Ask BUD Buddy about your rights →
      </Text>

      <View className="mt-1.5">
        <Button
          variant="ink"
          title={compensation ? `Claim my €${compensation}` : "Write a complaint"}
          icon="mail"
          onPress={() => router.push("/complaint")}
        />
      </View>
    </ScrollView>
  );
}

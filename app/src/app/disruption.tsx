import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getHotels, getRights } from "@/api";
import { Button } from "@/components/Button";
import { ConfidenceLine } from "@/components/ConfidenceLine";
import { Icon } from "@/components/Icon";
import { SourceChip } from "@/components/SourceChip";
import { SourceLine } from "@/components/SourceLine";
import { airlineName, cityName, disruptionTitle, flightRouteText, formatDuration, timeOf } from "@/format";
import { isDisrupted, useStore } from "@/store";
import type { FlightStatus, Hotel, RightsResponse, Ticket } from "@/types";

interface SectionProps {
  number: number;
  title: string;
  children: React.ReactNode;
}

function Section({ number, title, children }: SectionProps) {
  return (
    <View className="gap-3 rounded-card bg-bg p-5">
      <Text className="text-sm font-semibold uppercase tracking-wider text-muted">
        {number} · {title}
      </Text>
      {children}
    </View>
  );
}

function whatHappenedText(ticket: Ticket, flight: FlightStatus | null): string {
  const destination = cityName(ticket.to);
  const departure = timeOf(flight?.scheduled_dep);
  if (flight?.status === "cancelled") {
    return `The airline cancelled your flight to ${destination}. It will not leave today at ${departure}.`;
  }
  if (flight?.status === "delayed") {
    const delay = formatDuration(flight.delay_min ?? 0);
    return `Your flight to ${destination} is delayed by ${delay}. New departure: ${timeOf(flight.estimated_dep)}.`;
  }
  return "Your flight is on schedule right now. If it gets delayed or cancelled, this page shows what to do.";
}

function stepsToTake(ticket: Ticket, flight: FlightStatus | null): string[] {
  const airline = airlineName(ticket.airline_iata);
  if (flight?.status === "cancelled") {
    return [
      `Don't leave the airport. Go to the ${airline} desk.`,
      "Choose: rebooking or a refund.",
      "Keep receipts for food, hotel and transport.",
      "Ask for the cancellation reason in writing.",
    ];
  }
  return [
    "Stay near your gate and watch the screens.",
    `Ask the ${airline} desk for meal vouchers.`,
    "Keep receipts for food and drinks.",
    "Ask for the reason for the delay in writing.",
  ];
}

function NumberedStep({ number, text }: { number: number; text: string }) {
  return (
    <View className="flex-row gap-3">
      <View className="h-7 w-7 items-center justify-center rounded-full bg-ink">
        <Text className="text-sm font-bold text-white">{number}</Text>
      </View>
      <Text className="flex-1 text-base text-ink">{text}</Text>
    </View>
  );
}

function CareGrid({ items }: { items: string[] }) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {items.map((item) => (
        <View key={item} className="w-[48%] rounded-xl bg-surface p-3">
          <Text className="text-base text-ink">{item}</Text>
        </View>
      ))}
    </View>
  );
}

interface RightsSectionProps {
  rights: RightsResponse | null;
  loading: boolean;
  flight: FlightStatus | null;
}

function RightsSection({ rights, loading, flight }: RightsSectionProps) {
  if (loading) {
    return <ActivityIndicator className="my-4" />;
  }
  if (!rights) {
    return <Text className="text-base text-muted">Could not load your rights. Ask at the airline desk.</Text>;
  }

  const distance = flight?.distance_km ? ` · ~${Math.round(flight.distance_km)} km` : "";

  return (
    <View className="gap-4">
      {rights.compensation_eur ? (
        <View className="rounded-2xl bg-primary-soft p-4">
          <Text className="text-base text-primary">You may be entitled to compensation</Text>
          <Text className="text-4xl font-bold text-primary">up to €{rights.compensation_eur}</Text>
          <Text className="text-sm text-primary">EU 261/2004, Art. 7{distance}</Text>
        </View>
      ) : (
        <Text className="text-base text-ink">{rights.summary}</Text>
      )}

      {rights.care.length > 0 ? (
        <View className="gap-3">
          <Text className="text-base font-bold text-ink">Right to care (Art. 9) — free:</Text>
          <CareGrid items={rights.care} />
        </View>
      ) : null}

      {flight?.status === "cancelled" ? (
        <Text className="text-base text-ink">
          Your choice (Art. 8): <Text className="font-bold">a refund</Text> or{" "}
          <Text className="font-bold">rebooking</Text> on another flight.
        </Text>
      ) : null}

      <View className="flex-row gap-3 rounded-2xl bg-warning-soft p-4">
        <Icon name="info" color="warning" size={20} />
        <Text className="flex-1 text-base text-warning">
          If the cause was extraordinary circumstances (weather, air traffic control strikes), there may be no
          compensation. Your right to care stays.
        </Text>
      </View>

      <ConfidenceLine confidence="medium" text="Medium confidence · the airline has not given a reason yet" />

      {rights.sources.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {rights.sources.map((source) => (
            <SourceChip key={source.title} source={source} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function HelpSection({ hasNeeds }: { hasNeeds: boolean }) {
  const placeId = hasNeeds ? "prm_sky" : "info_sky";
  const title = hasNeeds ? "PRM assistance desk" : "Information desk";
  const subtitle = hasNeeds ? "Free · EU 1107/2006 · SkyCourt, step-free" : "Open 24/7 · SkyCourt";
  const icon = hasNeeds ? "wheelchair" : "info";

  return (
    <View className="gap-4">
      <View className="flex-row items-center gap-4">
        <View className="h-12 w-12 items-center justify-center rounded-xl bg-primary-soft">
          <Icon name={icon} color="primary" />
        </View>
        <View className="flex-1">
          <Text className="text-lg font-semibold text-ink">{title}</Text>
          <Text className="text-sm text-muted">{subtitle}</Text>
        </View>
      </View>
      <Button
        title="Route to the desk"
        variant="soft"
        onPress={() => router.navigate({ pathname: "/map", params: { routeTo: placeId } })}
      />
    </View>
  );
}

function HotelRow({ hotel }: { hotel: Hotel }) {
  function openHotel() {
    if (hotel.url) {
      WebBrowser.openBrowserAsync(hotel.url);
    }
  }
  return (
    <Pressable onPress={openHotel} className="flex-row items-center justify-between border-b border-border py-3">
      <Text className="flex-1 text-base font-semibold text-ink">{hotel.name}</Text>
      <Text className="text-base text-muted">{hotel.distance_km.toFixed(1)} km</Text>
    </Pressable>
  );
}

export default function DisruptionScreen() {
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const needs = useStore((state) => state.needs);
  const refreshFlight = useStore((state) => state.refreshFlight);

  const [rights, setRights] = useState<RightsResponse | null>(null);
  const [rightsLoading, setRightsLoading] = useState(true);
  const [hotels, setHotels] = useState<Hotel[]>([]);

  const flightIata = ticket?.flight_iata ?? "";
  const flightLoaded = flight !== null;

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
    getRights(flightIata)
      .then(setRights)
      .catch(() => setRights(null))
      .finally(() => setRightsLoading(false));
    getHotels()
      .then(setHotels)
      .catch(() => setHotels([]));
  }, [flightIata]);

  if (!ticket) {
    return null;
  }

  const disrupted = isDisrupted(flight);

  return (
    <View className="flex-1 bg-surface">
      <View className="bg-danger px-5 pb-5" style={{ paddingTop: insets.top + 8 }}>
        <Pressable onPress={() => router.back()} className="-ml-2 h-11 w-11 items-center justify-center" accessibilityLabel="Back">
          <Icon name="back" color="white" />
        </Pressable>
        <Text className="mt-2 text-3xl font-bold text-white">{disruptionTitle(flight)}</Text>
        <Text className="mt-1 text-base text-white">{flightRouteText(ticket, flight)}</Text>
      </View>

      <ScrollView contentContainerClassName="gap-4 p-4" contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <Section number={1} title="What happened">
          <Text className="text-lg text-ink">{whatHappenedText(ticket, flight)}</Text>
          {flight ? <SourceLine source={flight.source} updatedAt={flight.updated_at} /> : null}
        </Section>

        {disrupted ? (
          <>
            <Section number={2} title="What to do now">
              {stepsToTake(ticket, flight).map((step, index) => (
                <NumberedStep key={step} number={index + 1} text={step} />
              ))}
            </Section>

            <Section number={3} title="Your rights">
              <RightsSection rights={rights} loading={rightsLoading} flight={flight} />
            </Section>

            <Section number={4} title="Help for you">
              <HelpSection hasNeeds={needs.length > 0} />
            </Section>

            <Section number={5} title="Hotels nearby">
              {hotels.map((hotel) => (
                <HotelRow key={hotel.name} hotel={hotel} />
              ))}
              <Text className="text-sm text-muted">Source: OpenStreetMap</Text>
            </Section>

            <Button title="Write a complaint" icon="mail" variant="dark" onPress={() => router.push("/complaint")} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

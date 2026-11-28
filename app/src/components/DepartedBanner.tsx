import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { cityName, flightNumber, shortDate, timeOf } from "@/format";
import { hasDeparted, useStore } from "@/store";
import type { FlightStatus, Ticket } from "@/types";

export function departedText(ticket: Ticket, flight: FlightStatus | null): string {
  const departure = flight?.estimated_dep ?? flight?.scheduled_dep ?? null;
  const to = ticket.to ? ` to ${cityName(ticket.to)}` : "";
  const when = departure ? ` on ${shortDate(departure)} at ${timeOf(departure)}` : "";
  return `${flightNumber(ticket.flight_iata)}${to} left${when}.`;
}

export function DepartedBanner() {
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);

  if (!ticket || !hasDeparted(flight)) {
    return null;
  }

  return (
    <Pressable
      onPress={() => router.navigate("/flight")}
      className="flex-row items-center gap-4 bg-ink px-5 pb-4 active:opacity-90"
      style={{ paddingTop: insets.top + 12 }}
      accessibilityRole="button"
    >
      <Icon name="plane" color="white" size={26} />
      <View className="flex-1">
        <Text className="text-lg font-bold text-white">Your flight has already departed</Text>
        <Text className="text-base text-white">{departedText(ticket, flight)} This ticket is no longer valid.</Text>
      </View>
      <Icon name="chevronRight" color="white" />
    </Pressable>
  );
}

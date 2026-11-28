import { Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { airlineName, formatDuration, minutesUntil } from "@/format";
import { hasDeparted } from "@/store";
import type { FlightStatus, Ticket } from "@/types";

interface BoardingCountdownProps {
  ticket: Ticket;
  flight: FlightStatus | null;
}

interface CountdownText {
  label: string;
  value: string;
}

function countdownText(flight: FlightStatus): CountdownText {
  if (hasDeparted(flight)) {
    return { label: "Your flight", value: "Has departed" };
  }
  const minutes = minutesUntil(flight.boarding_start);
  if (minutes === null) {
    return { label: "Boarding time", value: "Not announced yet" };
  }
  if (minutes <= 0) {
    return { label: "Boarding is open", value: `Go to gate ${flight.gate ?? ""}`.trim() };
  }
  return { label: "Boarding starts in", value: formatDuration(minutes) };
}

export function BoardingCountdown({ ticket, flight }: BoardingCountdownProps) {
  if (!flight) {
    return null;
  }

  if (flight.status === "cancelled") {
    return (
      <View className="flex-row items-center rounded-card bg-border p-5">
        <View className="flex-1">
          <Text className="text-base text-muted">There will be no boarding</Text>
          <Text className="text-2xl font-bold text-ink">Wait at the {airlineName(ticket.airline_iata)} desk</Text>
        </View>
        <Icon name="clock" color="muted" size={36} />
      </View>
    );
  }

  const text = countdownText(flight);
  return (
    <View className="flex-row items-center rounded-card bg-primary p-5">
      <View className="flex-1">
        <Text className="text-base text-primary-soft">{text.label}</Text>
        <Text className="text-3xl font-bold text-white">{text.value}</Text>
      </View>
      <Icon name="clock" color="white" size={36} />
    </View>
  );
}

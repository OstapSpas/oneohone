import { Text, View } from "react-native";

import { Badge, type BadgeTone } from "@/components/Badge";
import { Card } from "@/components/Card";
import { airlineName, cityName, flightNumber, timeOf } from "@/format";
import { hasDeparted } from "@/store";
import type { FlightStatus, Ticket } from "@/types";

interface FlightCardProps {
  ticket: Ticket;
  flight: FlightStatus | null;
}

interface StatusInfo {
  label: string;
  tone: BadgeTone;
}

function statusInfo(flight: FlightStatus | null): StatusInfo {
  if (!flight) {
    return { label: "Loading…", tone: "neutral" };
  }
  if (flight.status === "cancelled") {
    return { label: "Cancelled", tone: "danger" };
  }
  if (hasDeparted(flight)) {
    return { label: "Departed", tone: "neutral" };
  }
  if (flight.status === "delayed") {
    const delay = flight.delay_min ?? 0;
    const tone = delay >= 120 ? "danger" : "warning";
    return { label: `Delayed ${delay} min`, tone };
  }
  if (flight.status === "boarding") {
    return { label: "Boarding", tone: "primary" };
  }
  return { label: "On time", tone: "success" };
}

interface DetailProps {
  label: string;
  value: string;
  highlight?: boolean;
}

function Detail({ label, value, highlight = false }: DetailProps) {
  const valueClass = highlight ? "text-primary" : "text-ink";
  return (
    <View className="flex-1">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className={`text-2xl font-bold ${valueClass}`}>{value}</Text>
    </View>
  );
}

export function FlightCard({ ticket, flight }: FlightCardProps) {
  const status = statusInfo(flight);
  const departureTime = timeOf(flight?.estimated_dep ?? flight?.scheduled_dep);
  const isDelayed = flight?.status === "delayed";

  return (
    <Card>
      <View className="flex-row items-center justify-between">
        <Text className="text-base font-semibold text-ink">
          {flightNumber(ticket.flight_iata)} · {airlineName(ticket.airline_iata)}
        </Text>
        <Badge label={status.label} tone={status.tone} withDot />
      </View>

      <View className="mt-4 flex-row items-end justify-between">
        <View>
          <Text className="text-sm text-muted">{cityName(ticket.from)}</Text>
          <Text className="text-4xl font-bold text-ink">{ticket.from}</Text>
          <View className="flex-row items-center gap-2">
            {isDelayed ? <Text className="text-base text-muted line-through">{timeOf(flight?.scheduled_dep)}</Text> : null}
            <Text className={`text-base font-semibold ${isDelayed ? "text-danger" : "text-ink"}`}>{departureTime}</Text>
          </View>
        </View>

        <View className="mx-4 mb-8 flex-1 border-t-2 border-dashed border-border" />

        <View className="items-end">
          <Text className="text-sm text-muted">{ticket.to ? cityName(ticket.to) : "Destination"}</Text>
          <Text className="text-4xl font-bold text-ink">{ticket.to || "—"}</Text>
          <Text className="text-base text-transparent">—</Text>
        </View>
      </View>

      <View className="mt-4 flex-row border-t border-border pt-4">
        <Detail label="Gate" value={flight?.gate ?? "—"} highlight />
        <Detail label="Terminal" value={flight?.terminal ?? "—"} />
        <Detail label="Boarding" value={timeOf(flight?.boarding_start)} />
        <Detail label="Seat" value={ticket.seat ?? "—"} />
      </View>
    </Card>
  );
}

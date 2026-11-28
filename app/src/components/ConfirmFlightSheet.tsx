import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { airlineName, cityName, flightNumber, maskPnr, passengerShortName, shortDate } from "@/format";
import type { Ticket } from "@/types";

interface ConfirmFlightSheetProps {
  ticket: Ticket | null;
  onConfirm: () => void;
  onReject: () => void;
}

interface DetailProps {
  label: string;
  value: string;
}

function Detail({ label, value }: DetailProps) {
  return (
    <View className="flex-1">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className="text-lg font-semibold text-ink">{value}</Text>
    </View>
  );
}

interface AirportProps {
  code: string;
  alignRight?: boolean;
}

function Airport({ code, alignRight = false }: AirportProps) {
  const alignClass = alignRight ? "items-end" : "items-start";
  return (
    <View className={alignClass}>
      <Text className="text-4xl font-bold text-ink">{code || "—"}</Text>
      <Text className="text-base text-muted">{code ? cityName(code) : "Unknown"}</Text>
    </View>
  );
}

export function ConfirmFlightSheet({ ticket, onConfirm, onReject }: ConfirmFlightSheetProps) {
  const insets = useSafeAreaInsets();

  if (!ticket) {
    return null;
  }

  const hasPassenger = ticket.passenger_name !== "";

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onReject}>
      <Pressable className="flex-1 bg-ink/50" onPress={onReject} />
      <View className="rounded-t-3xl bg-bg px-5 pt-3" style={{ paddingBottom: insets.bottom + 20 }}>
        <View className="mb-5 h-1.5 w-10 self-center rounded-full bg-border" />

        <View className="flex-row items-center gap-3">
          <View className="h-9 w-9 items-center justify-center rounded-full bg-success-soft">
            <Icon name="check" color="success" size={18} />
          </View>
          <Text className="text-base font-semibold text-success-text">
            {hasPassenger ? "Ticket read" : "Flight found"}
          </Text>
        </View>

        <Text className="mt-4 text-3xl font-bold text-ink">Is this your flight?</Text>

        <View className="mt-5 rounded-card border border-border p-5">
          <View className="flex-row items-center justify-between">
            <Text className="text-base font-semibold text-ink">
              {flightNumber(ticket.flight_iata)} · {airlineName(ticket.airline_iata)}
            </Text>
            <Text className="text-base text-muted">{shortDate(ticket.date)}</Text>
          </View>

          <View className="mt-4 flex-row items-center justify-between">
            <Airport code={ticket.from} />
            <Icon name="arrowRight" color="muted" size={26} />
            <Airport code={ticket.to} alignRight />
          </View>

          {hasPassenger ? (
            <View className="mt-4 flex-row border-t border-border pt-4">
              <Detail label="Passenger" value={passengerShortName(ticket.passenger_name)} />
              <Detail label="Seat" value={ticket.seat ?? "—"} />
              <Detail label="Booking" value={maskPnr(ticket.pnr)} />
            </View>
          ) : null}
        </View>

        {hasPassenger ? (
          <Text className="mt-4 text-sm text-muted">
            The booking code is hidden — anyone who has it can manage your ticket.
          </Text>
        ) : null}

        <View className="mt-5 gap-3">
          <Button title="Yes, that's my flight" onPress={onConfirm} />
          <Button title="No, enter it manually" variant="secondary" onPress={onReject} />
        </View>
      </View>
    </Modal>
  );
}

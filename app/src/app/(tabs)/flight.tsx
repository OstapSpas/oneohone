import { router } from "expo-router";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { setMockFlightScenario, USE_MOCKS, type MockFlightScenario } from "@/api";
import { BoardingCountdown } from "@/components/BoardingCountdown";
import { Button } from "@/components/Button";
import { FlightCard } from "@/components/FlightCard";
import { LanguagePill } from "@/components/LanguagePill";
import { SourceLine } from "@/components/SourceLine";
import { ZoneNote } from "@/components/ZoneNote";
import { useTopPadding } from "@/hooks";
import { useStore } from "@/store";

const DEMO_SCENARIOS: MockFlightScenario[] = ["scheduled", "delayed", "cancelled"];
let demoScenarioIndex = 0;

export default function FlightScreen() {
  const topPadding = useTopPadding(24);
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const mode = useStore((state) => state.mode);
  const flightLoading = useStore((state) => state.flightLoading);
  const refreshFlight = useStore((state) => state.refreshFlight);
  const setAtAirport = useStore((state) => state.setAtAirport);

  function switchDemoScenario() {
    if (!USE_MOCKS) {
      return;
    }
    demoScenarioIndex = (demoScenarioIndex + 1) % DEMO_SCENARIOS.length;
    setMockFlightScenario(DEMO_SCENARIOS[demoScenarioIndex]);
    refreshFlight();
  }

  function handleAtAirport() {
    setAtAirport(true);
    router.navigate("/next");
  }

  if (!ticket) {
    return null;
  }

  return (
    <ScrollView
      className="flex-1 bg-surface"
      contentContainerClassName="gap-4 px-5"
      contentContainerStyle={{ paddingTop: topPadding, paddingBottom: 120 }}
      refreshControl={<RefreshControl refreshing={flightLoading} onRefresh={refreshFlight} />}
    >
      <View className="flex-row items-center justify-between">
        <Pressable onLongPress={switchDemoScenario} delayLongPress={800}>
          <Text className="text-4xl font-bold text-ink">My flight</Text>
        </Pressable>
        <LanguagePill />
      </View>

      <FlightCard ticket={ticket} flight={flight} />

      {flight ? (
        <>
          <BoardingCountdown ticket={ticket} flight={flight} />
          {flight.status !== "cancelled" ? <ZoneNote schengen={flight.schengen ?? ticket.schengen} /> : null}
          <SourceLine source={flight.source} updatedAt={flight.updated_at} />
        </>
      ) : (
        <ActivityIndicator className="mt-6" />
      )}

      {mode === "home" ? (
        <Button title="I'm at the airport" icon="pin" variant="dark" onPress={handleAtAirport} />
      ) : null}

      {mode === "disruption" ? (
        <Button title="What should I do?" variant="danger" onPress={() => router.push("/disruption")} />
      ) : null}
    </ScrollView>
  );
}

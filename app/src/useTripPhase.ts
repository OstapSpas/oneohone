import { getTripPhase, type TripPhase } from "@/flightState";
import { useStore } from "@/store";

export function useTripPhase(): TripPhase {
  const ticket = useStore((state) => state.ticket);
  const flight = useStore((state) => state.flight);
  const boarded = useStore((state) => state.boarded);
  const airport = useStore((state) => state.airport);
  const atAirport = useStore((state) => state.atAirport);

  if (!ticket) {
    return "departure";
  }
  return getTripPhase(ticket, flight, boarded, airport?.iata ?? null, atAirport);
}

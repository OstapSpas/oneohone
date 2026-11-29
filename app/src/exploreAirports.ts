import { useEffect, useState } from "react";

import { getMapAirports } from "@/api";
import { cityName } from "@/format";
import airportsMock from "@/mocks/airports.json";
import type { DetectedAirport } from "@/types";

export interface AirportChoice {
  iata: string;
  city: string;
  name: string;
}

export const COMING_SOON: AirportChoice[] = [
  { iata: "VIE", city: "Vienna", name: "Vienna International" },
  { iata: "BCN", city: "Barcelona", name: "Barcelona El Prat" },
  { iata: "LTN", city: "London Luton", name: "London Luton" },
];

function toChoice(airport: DetectedAirport): AirportChoice {
  const city = airport.city ?? cityName(airport.iata);
  const name = airport.country ? `${airport.name} · ${airport.country}` : airport.name;
  return { iata: airport.iata, city, name };
}

const FALLBACK_AIRPORTS = (airportsMock.airports as DetectedAirport[]).map(toChoice);

export function matchesAirport(airport: AirportChoice, query: string): boolean {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) {
    return true;
  }
  const searchText = `${airport.iata} ${airport.city} ${airport.name}`.toLowerCase();
  return searchText.includes(cleanQuery);
}

export function useMapAirports(enabled: boolean): AirportChoice[] {
  const [airports, setAirports] = useState<AirportChoice[]>(FALLBACK_AIRPORTS);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    getMapAirports()
      .then((list) => {
        const withMap = list.filter((airport) => airport.has_map);
        if (withMap.length > 0) {
          setAirports(withMap.map(toChoice));
        }
      })
      .catch(() => setAirports(FALLBACK_AIRPORTS));
  }, [enabled]);

  return airports;
}

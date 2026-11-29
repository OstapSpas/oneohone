const AIRLINE_WEBSITES: Record<string, string> = {
  W6: "https://wizzair.com",
  W4: "https://wizzair.com",
  WR: "https://wizzair.com",
  FR: "https://www.ryanair.com",
  U2: "https://www.easyjet.com",
  LH: "https://www.lufthansa.com",
};

interface AirlineTicket {
  airline_iata: string;
  flight_iata: string;
}

export function airlineWebsite(ticket: AirlineTicket): string | null {
  const code = (ticket.airline_iata || ticket.flight_iata.slice(0, 2)).trim().toUpperCase();
  return AIRLINE_WEBSITES[code] ?? null;
}

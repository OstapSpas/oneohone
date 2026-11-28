/**
 * Mock data used when USE_MOCKS is true (see src/api.ts).
 * Shapes match backend/app/models/schemas.py. The demo flight mirrors the
 * backend's mock flight (W62269, BUD → LTN, non-Schengen).
 */
import type {
  ChatRequest,
  ChatResponse,
  ComplaintRequest,
  ComplaintResponse,
  FlightStatus,
  FlightStatusCode,
  Hotel,
  LocateResponse,
  Place,
  RightsResponse,
  Route,
  Ticket,
} from "@/types";

const inMinutes = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const today = () => new Date().toISOString().slice(0, 10);

export const mockTicket = (): Ticket => ({
  passenger_name: "SPAS/OSTAP",
  pnr: "K7XQ2M",
  flight_iata: "W62269",
  airline_iata: "W6",
  from: "BUD",
  to: "LTN",
  date: today(),
  seat: "14C",
  schengen: false,
});

/** Demo switch for the mock flight — mirrors POST /api/demo/flight on the backend. */
export type MockScenario = Extract<FlightStatusCode, "scheduled" | "delayed" | "cancelled">;
let scenario: MockScenario = "scheduled";
export const setMockScenario = (s: MockScenario) => {
  scenario = s;
};
export const getMockScenario = () => scenario;

const DEP_IN_MIN = 150;

export const mockFlight = (): FlightStatus => {
  const base: FlightStatus = {
    flight_iata: "W62269",
    status: "scheduled",
    scheduled_dep: inMinutes(DEP_IN_MIN),
    estimated_dep: inMinutes(DEP_IN_MIN),
    delay_min: 0,
    gate: "B4",
    terminal: "2B",
    boarding_start: inMinutes(DEP_IN_MIN - 40),
    distance_km: 1449,
    source: "mock",
    updated_at: new Date().toISOString(),
  };
  if (scenario === "delayed") {
    return {
      ...base,
      status: "delayed",
      delay_min: 190,
      estimated_dep: inMinutes(DEP_IN_MIN + 190),
      boarding_start: inMinutes(DEP_IN_MIN + 150),
    };
  }
  if (scenario === "cancelled") {
    return { ...base, status: "cancelled", estimated_dep: null, boarding_start: null, gate: null };
  }
  return base;
};

export const mockPlaces: Place[] = [
  { id: "gate_b4", name: "Gate B4", category: "gate", node_id: "gate_b4", x: 1360, y: 250, floor: 1, zone: "airside_non_schengen", hours: "24/7", accessible: true, source: "OSM" },
  { id: "cafe_costa_skycourt", name: "Costa Coffee", category: "cafe", node_id: "skycourt", x: 780, y: 360, floor: 1, zone: "airside_schengen", hours: "04:30-22:00", accessible: true, source: "bud.hu", description: "Coffee and snacks, SkyCourt" },
  { id: "food_burger_pb", name: "Burger King", category: "food", node_id: "pb1", x: 1105, y: 355, floor: 1, zone: "airside_non_schengen", hours: "05:00-23:00", accessible: true, source: "bud.hu" },
  { id: "food_mezzanine", name: "SkyCourt Food Court", category: "food", node_id: "mz_food", x: 800, y: 300, floor: 2, zone: "airside_schengen", hours: "04:30-22:00", accessible: true, source: "bud.hu" },
  { id: "toilet_pb", name: "Toilets (Pier B)", category: "toilet", node_id: "pb2", x: 1245, y: 355, floor: 1, zone: "airside_non_schengen", hours: "24/7", accessible: true, source: "OSM" },
  { id: "toilet_sky", name: "Toilets (SkyCourt)", category: "toilet", node_id: "skycourt", x: 760, y: 395, floor: 1, zone: "airside_schengen", hours: "24/7", accessible: true, source: "OSM" },
  { id: "pharmacy", name: "Pharmacy (Patika)", category: "pharmacy", node_id: "pharm_n", x: 800, y: 600, floor: 1, zone: "landside", hours: "07:00-21:00", accessible: true, source: "bud.hu" },
  { id: "info_sky", name: "Information Desk (SkyCourt)", category: "info", node_id: "skycourt", x: 820, y: 375, floor: 1, zone: "airside_schengen", hours: "24/7", accessible: true, source: "bud.hu" },
  { id: "prm_sky", name: "PRM Point (SkyCourt)", category: "prm_assist", node_id: "skycourt", x: 840, y: 360, floor: 1, zone: "airside_schengen", hours: "24/7", accessible: true, source: "bud.hu" },
  { id: "lounge_sky", name: "Platinum Lounge", category: "lounge", node_id: "mz_esc", x: 900, y: 440, floor: 2, zone: "airside_schengen", hours: "05:00-22:00", accessible: true, source: "bud.hu" },
];

export const mockRoute = (to: string): Route => {
  const place = mockPlaces.find((p) => p.id === to || p.node_id === to) ?? mockPlaces[0];
  return {
    from_node: "skycourt",
    to_node: place.node_id,
    path: [
      { x: 800, y: 380, floor: 1 },
      { x: 1000, y: 380, floor: 1 },
      { x: place.x, y: place.y, floor: place.floor },
    ],
    distance_m: 420,
    minutes: 6,
    steps: [
      "Leave SkyCourt heading east",
      "Pass passport control into Pier B",
      `Continue to ${place.name}`,
    ],
    accessible: true,
  };
};

export const mockHotels: Hotel[] = [
  { name: "Ibis Styles Budapest Airport", lat: 47.4361, lon: 19.2556, distance_km: 2.1, url: "https://all.accor.com", address: "Budapest, Üllői út 1" },
  { name: "Airport Hotel Budapest", lat: 47.4164, lon: 19.2492, distance_km: 3.4, address: "Vecsés, Lincoln út 1" },
  { name: "Hotel Stáció", lat: 47.4193, lon: 19.2663, distance_km: 4.0, address: "Vecsés, Fő utca 20" },
];

export const mockRights = (): RightsResponse => {
  if (scenario === "scheduled") {
    return {
      summary: "Your flight is on time — no EU261 rights apply right now.",
      compensation_eur: null,
      care: [],
      conditions: [],
      sources: [{ title: "Regulation (EC) No 261/2004", url: "https://eur-lex.europa.eu/eli/reg/2004/261/oj" }],
    };
  }
  return {
    summary:
      scenario === "cancelled"
        ? "Your flight was cancelled. You can choose a refund or re-routing, and you may be owed €400."
        : "Your flight is delayed over 3 hours. You may be owed €400 compensation.",
    compensation_eur: 400,
    care: ["Meals and refreshments", "Two phone calls or emails", "Hotel and transfer if overnight"],
    conditions: [
      "Flight departs from an EU airport",
      "Not caused by extraordinary circumstances (e.g. weather, ATC strike)",
      "€250 up to 1,500 km; €400 for 1,500–3,500 km",
    ],
    sources: [{ title: "Regulation (EC) No 261/2004", url: "https://eur-lex.europa.eu/eli/reg/2004/261/oj" }],
  };
};

export const mockChat = (req: ChatRequest): ChatResponse => {
  const q = req.message.toLowerCase();
  if (/(coffee|food|eat|cafe|кав|їж)/.test(q)) {
    return {
      answer: "Closest food near Gate B4 is **Burger King** in Pier B (open until 23:00). Costa Coffee is in SkyCourt, about 6 minutes away.",
      sources: [{ title: "bud.hu — Shops & restaurants", url: "https://www.bud.hu" }],
      confidence: "high",
      actions: [{ type: "show_places", place_ids: ["food_burger_pb", "cafe_costa_skycourt"] }],
    };
  }
  if (/(gate|where|route|ґейт|гейт)/.test(q)) {
    return {
      answer: "Your gate is **B4** in Pier B (non-Schengen). Go through passport control — it's about a 6-minute walk.",
      sources: [],
      confidence: "high",
      actions: [{ type: "show_route", to_place_id: "gate_b4" }],
    };
  }
  if (/(delay|cancel|compens|rights|затрим|скас)/.test(q)) {
    return {
      answer: "Under EU261 you may be entitled to compensation if you arrive 3+ hours late. Open the disruption screen to see your options.",
      sources: [{ title: "Regulation (EC) No 261/2004", url: "https://eur-lex.europa.eu/eli/reg/2004/261/oj" }],
      confidence: "medium",
      actions: [{ type: "open_screen", screen: "disruption" }],
    };
  }
  return {
    answer: "I'm your BUD Buddy. Ask me about your gate, food, toilets, or what to do if your flight is delayed.",
    sources: [],
    confidence: "low",
    actions: [],
  };
};

export const mockLocate = (): LocateResponse => ({
  node_id: "skycourt",
  place_id: "info_sky",
  read_text: "SkyCourt · Gates A1–A4 ← · B2–B4 →",
  confidence: "medium",
});

export const mockComplaint = (req: ComplaintRequest): ComplaintResponse => {
  const t = req.ticket;
  const f = req.flight;
  const what = f.status === "cancelled" ? "was cancelled" : `was delayed by ${f.delay_min ?? 0} minutes`;
  return {
    subject: `EU261 compensation claim — flight ${t.flight_iata} on ${t.date}, booking ${t.pnr}`,
    body: [
      "Dear Sir or Madam,",
      "",
      `I was a passenger on flight ${t.flight_iata} from ${t.from} to ${t.to} on ${t.date} (booking reference ${t.pnr}). The flight ${what}.`,
      "",
      "Under Regulation (EC) No 261/2004 I request compensation of €400, as well as reimbursement of any care expenses incurred.",
      req.details ? `\nAdditional details: ${req.details}\n` : "",
      "Please reply within 14 days.",
      "",
      "Kind regards,",
      t.passenger_name.split("/").reverse().join(" "),
    ].join("\n"),
    to_email: "customer.relations@wizzair.com",
  };
};

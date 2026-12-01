# Air Buddy

**The airport that answers back.** A mobile assistant for passengers at Budapest Ferenc Liszt
International Airport (BUD). It reads your boarding pass, tracks your flight, routes you through
the terminal and answers questions with sources.

Built at Hackathon 2026, Challenge #6.

## What it does

- **Your flight, from your ticket.** Scan the boarding-pass barcode, import the PDF or type the
  flight number. The app shows the gate, terminal, boarding countdown and delays, and tells you
  whether the route leaves the Schengen area (passport control).
- **Indoor navigation.** A multi-floor terminal map built from OpenStreetMap. The app gives
  walking routes to gates, security, shops, toilets, lounges and assistance desks, with floor
  changes. A step-free mode prefers lifts.
- **"Where am I?" without GPS.** GPS is unreliable indoors, so you photograph the nearest sign.
  A vision model reads the text and plain code matches it against gate and venue names. If the
  match is ambiguous, the app shows candidates; if nothing matches, you place yourself on the
  map by hand.
- **An assistant that cites its sources.** The chat covers your flight, the terminal, baggage,
  check-in, documents and passenger rights. Every answer is built from tool results (flight data,
  places, routes, airport documents) and links its sources. The server drops citations the model
  was not given, and when no source is found the assistant sends you to the information desk.
- **Disruptions and passenger rights.** Delayed, cancelled and missed flights get their own
  screen: what happened, what to do next and what you may be entitled to under EU261/2004. Code
  computes the compensation amount from distance and delay and cites the articles; the model never
  produces the figure. The app can also draft a complaint letter and list nearby hotels.
- **Getting there and away.** Bus 100E and taxi to the airport, the way out after landing.
- **Four languages:** English, Ukrainian, Hungarian, German.

## How it works

```
 Expo app (iOS / Android / web)
   │  src/api.ts — the only place that talks to the backend
   ▼
 FastAPI backend ──── flight data: mock · cached · live (AeroDataBox, AviationStack)
   ├── ticket parsing     BCBP barcodes via zxing-cpp, PDFs via PyMuPDF
   ├── airport graph      per-airport OSM package → routable graph, Dijkstra routing
   ├── /map/              MapLibre map page, shown in a WebView / iframe
   └── AI module          tool-calling agent · hybrid RAG · vision · rights · complaints
          │
          ▼
     OpenAI-compatible LLM gateway (glm-5.3-flash, deepseek-v4.1-flash fallback, bge-m3 embeddings)
```

The AI module is built so you can check what it says:

- **Facts come from tools.** Flight status, opening hours and routes are lookups, not model
  memory.
- **Sources can't be invented.** Each tool result gets an id (`S1`, `S2`…); the server maps
  cited ids to real titles and URLs and drops unknown ids.
- **Confidence is capped.** No source means low confidence; opening hours, flight status and mock
  data cap it at medium.
- **Legal numbers are computed.** EU261 compensation comes from deterministic code. The model only
  translates, and a translation that changes any number is rejected.
- **Personal data stays out of the model.** Complaint letters use `{{PASSENGER_NAME}}`, `{{PNR}}` and
  `{{AMOUNT}}` placeholders, and a polished draft that loses a placeholder or a number falls back
  to the template.

Retrieval is hybrid: BM25 for exact terms plus `bge-m3` embeddings for meaning in any language,
merged by reciprocal rank fusion. The knowledge base is built from bud.hu, EU 261/2004,
EU 1107/2006 and Your Europe.

## Repository layout

| Path | What it is |
|---|---|
| [`app/`](app/) | Mobile app: React Native, Expo Router, TypeScript, NativeWind, Zustand |
| [`backend/app/`](backend/app/) | FastAPI service: routers, services, shared schemas |
| [`backend/app/ai/`](backend/app/ai/) | AI module: LLM client, agent, RAG, vision, rights, complaints, knowledge base |
| [`backend/web/map/`](backend/web/map/) | MapLibre map page served at `/map/` |
| [`backend/data/`](backend/data/) | Airport packages (BUD, MAD), places, test flights |
| [`frontend/`](frontend/) | Map tooling: floor-plan editor, OSM fetch scripts |
| [`docs/`](docs/) | API reference, map contract, [developer notes](docs/development.md) |
| [`DESIGN.md`](DESIGN.md) | Visual direction for the map and navigation screens |

## Quick start

You need Python 3.11+ and a current Node.js LTS.

**Backend**

```bash
cd backend
cp .env.example .env     # FLIGHT_MODE=mock works without any keys
./run.sh                 # creates .venv, installs deps, starts uvicorn
# API docs: http://localhost:8000/docs · map: http://localhost:8000/map/?airport=BUD
```

Without `LLM_API_KEY` and `LLM_BASE_URL` in `.env`, the app still runs, but chat, "Where am I?" and
translations need the LLM gateway. Live flight data needs `AERODATABOX_KEY` or `AVIATIONSTACK_KEY`
and `FLIGHT_MODE=live`.

**App**

```bash
cd app
npm install
cp .env.example .env     # EXPO_PUBLIC_USE_MOCKS=false uses the backend; true runs on bundled mocks
npx expo start --web     # or `npx expo start` and scan the QR code with Expo Go
```

On a phone, set `EXPO_PUBLIC_API_URL` in `app/.env` to your computer's LAN address, for example
`http://192.168.1.20:8000`.

**Docker** (backend only)

```bash
docker build -t air-buddy backend
docker run -p 8000:8000 --env-file backend/.env air-buddy
```

[`render.yaml`](render.yaml) deploys the same image to Render.

## Try it without real flights

Test flights live in [`backend/data/test_flights.json`](backend/data/test_flights.json) and never
call a flight API. Type one on the onboarding screen:

| Flight | Scenario |
|---|---|
| `WR2345` | BUD → MAD on time, gate A3 (Schengen) |
| `WR1001` | cancelled, BUD → BCN: €400 |
| `WR1002` | delayed 2 h, BUD → CDG: meals, no compensation |
| `WR1003` | delayed 30 h, BUD → LTN, non-Schengen: €250 |
| `WR1004` | departed yesterday (missed) |
| `WR1005` | cancelled yesterday, BUD → FCO: €250 |

The `WR1001`–`WR1005` times are relative to when the backend started. To switch any flight's
status during a demo:

```bash
curl -X POST localhost:8000/api/demo/flight -H 'Content-Type: application/json' \
     -d '{"flight_iata":"WR2345","status":"cancelled"}'
curl -X DELETE localhost:8000/api/demo/flight/WR2345     # back to the real status
```

To get a fake boarding pass to scan, run `./.venv/bin/python tools/gen_demo_ticket.py` in `backend/`. Never use a
real one: it contains your name and booking reference.

## Tests

```bash
cd backend
./.venv/bin/python -m pip install -r requirements-dev.txt
./.venv/bin/python -m pytest
```

There are about 340 tests covering the API contract, routing, flight providers, ticket parsing,
source and confidence rules, rights and complaint safety. Tests that call the LLM gateway are
skipped when there is no key or the gateway can't be reached. For the app, run
`npx tsc --noEmit` in `app/`.

## Main endpoints

| Endpoint | Purpose |
|---|---|
| `POST /api/ticket/parse`, `/parse-raw` | Boarding pass image/PDF or raw BCBP string → ticket |
| `GET /api/flight/{iata}` | Flight status |
| `GET /api/airport/{iata}/route`, `/exit-route` | Walking route inside the terminal |
| `GET /api/airport/{iata}/places` | Shops, gates, services on the map |
| `POST /api/airport/{iata}/locate` | Position from a photo of a sign |
| `POST /api/chat` | Assistant |
| `GET /api/rights` | EU261 assessment for a flight |
| `POST /api/complaint` | Complaint letter draft |
| `GET /api/transit`, `/api/hotels` | Getting to the airport, nearby hotels |

The full list is at `/docs` on a running backend. Models are in
[`backend/app/models/schemas.py`](backend/app/models/schemas.py).

## Limitations

- BUD has a full multi-floor map. MAD is a second package that shows the format works for other
  airports.
- Some map positions of curated venues are approximate.
- The backend can send Expo push notifications, but the app does not request permission yet and
  tokens are kept in memory.

## Disclaimer

Air Buddy is a hackathon project. It is not affiliated with or endorsed by Budapest Airport.
Compensation information is guidance based on EU261/2004, not legal advice.

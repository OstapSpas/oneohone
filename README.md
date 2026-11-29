# Air Buddy

**The airport that answers back.**

Air Buddy is a mobile assistant for air passengers, built for Budapest Ferenc Liszt International Airport (BUD). It starts from the passenger's actual boarding pass and actual position in the terminal, then answers the questions people really ask at an airport: *Where is my gate? Which floor am I on? Am I in the right queue? My flight is cancelled — what now, and may I be entitled to compensation?*

Expo / React Native app · FastAPI backend · tool-calling LLM with server-verified sources · multi-floor OpenStreetMap routing.

Read the hackathon write-up in [DEVPOST.md](DEVPOST.md).

---

## The problem

Airport information is fragmented. The gate is on a departure board, the route is on a paper map down the corridor, the baggage rule is on the airline's site, the compensation rule is in a regulation most passengers have never read, and "am I even in the right place?" is answered by a queue at the information desk.

The people this hurts most are the ones with the least slack: first-time flyers, families, passengers with reduced mobility, and anyone whose flight has just been disrupted.

## What Air Buddy does

- **The boarding pass is the starting point.** Scan the barcode, import the PDF, or type the flight number. The app parses the BCBP data and shows gate, terminal, boarding countdown, delay, and whether the route leaves the Schengen area, where passport control applies.
- **The terminal is a routable graph, not a picture.** Multi-floor indoor navigation with Dijkstra routing, floor changes, and a step-free mode that prefers lifts.
- **Position comes from the camera.** Photograph the nearest sign; the app reads it, matches it to known gates and venues, and places the passenger on the map.
- **Answers carry sources.** Factual chat replies are grounded in tool results and show source references. A citation the model was not given is dropped, and confidence is lowered.
- **Disruptions come with rights.** EU261/2004 amounts are estimated in code from distance and delay, with the applicable articles cited — the model does not produce the figure.
- **Accessibility is a first-class mode,** not an afterthought: step-free routing, PRM assistance guidance, and clear floor-change instructions.

---

## Key features

### Flight and ticket

- Boarding pass input from a camera scan (PDF417/Aztec via `zxing-cpp`), a PDF (`PyMuPDF`), a raw BCBP string, or a manually entered flight number.
- Flight status with gate, terminal, boarding countdown, delay, and an alert when the route leaves the Schengen area and passport control applies.
- Dedicated states for on-time, delayed, cancelled, missed, and "you have landed", each with its own actions.
- Flight status behind one provider interface with mock, cached and live modes; live data can come from AeroDataBox or AviationStack.

### Indoor navigation

- Per-airport map package generated offline from OpenStreetMap: floor plans, places, a node graph, and edges tagged with floor, stairs and lifts.
- Route planning over the graph with Dijkstra, including vertical transitions between floors.
- Step-free routing for wheelchair users and passengers with large luggage.
- Routes to a gate, to a specific place (toilets, pharmacy, lounge, assistance desk), and to the exit after landing.
- MapLibre map view with floor switching, route highlighting and a position marker sharing the same graph as the assistant's directions.

### Sign-photo localization

- A vision model extracts text from a photo of the nearest sign.
- Deterministic code matches that text against gate and venue names from the airport's map package.
- Ambiguous matches (a chain shop in several places) come back as candidates for the passenger to choose.
- No match means an explicit fallback: long-press the map to place yourself. A returned match can still be wrong, so the passenger can replace it by hand.

### AI assistant

- Tool-calling agent with tools for flight lookup, place search, routing, knowledge search, passenger rights, hotels, exit routing, source explanation and complaint drafting.
- Retrieval over airport documentation with hybrid search: BM25 plus embeddings (`bge-m3`), fused with reciprocal rank fusion; embeddings precomputed locally.
- Server-assigned source IDs rendered as references; unknown citations dropped; confidence capped when data is stale or incomplete.
- With no sources, the app says so and points to the information desk.
- Context chips built from the passenger's ticket, needs, airport and last known zone.
- Interface languages: English, Ukrainian, Hungarian, German.

### Disruptions, rights and complaints

- Dedicated disruption screen for delayed, cancelled and missed flights, with a step-by-step plan.
- EU261/2004 compensation estimated from distance and delay, with articles cited; wording is guidance, not legal advice.
- Right-to-care guidance (food, drink, accommodation) based on delay length.
- PRM / wheelchair assistance card with a route to the assistance desk.
- Nearby hotel suggestions.
- Complaint letter drafting: deterministic template, optional LLM polish, and validation that rejects a draft which loses a placeholder or alters a number.

### Before and after the airport

- Getting to the airport: public transport (including the 100E bus) and taxi options with travel-time estimates.
- Leaving the airport: exit routing from the arrival gate and onward transit.

---

## Main demonstration scenarios

1. **Departure.** Scan the demo boarding pass or enter `WR2345` → see gate A3, terminal, boarding countdown → follow the route to the gate. This is an intra-Schengen flight, so no routine border passport control is required.
2. **Lost indoors.** Open the map → photograph a sign (or use the manual sheet) → get placed on the correct floor → route from there.
3. **Food near the gate.** Ask the assistant for somewhere to eat on the way → it searches places, checks hours and walking time, answers with sources, and offers a route action.
4. **Cancellation.** Open `WR1001` → disruption screen with next steps, the EU261/2004 estimate for the route, care guidance, assistance desk and hotels → draft a complaint letter.
5. **Accessibility.** Enable the wheelchair need → routing switches to step-free paths via lifts, and the assistant accounts for it.

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["Expo / React Native app"]
    UI["Screens: onboarding, flight, map, assistant, disruption, complaint"]
    Store["Zustand store: ticket, needs, language, chat, navigation"]
    Map["MapLibre view + map bridge"]
    APIClient["Typed API client (+ mock mode)"]
  end

  subgraph Backend["FastAPI backend"]
    Routers["Routers: ticket, flight, map, airport, route, places, ai, hotels, transit, push, demo"]
    Services["Services: flights, airport graph, routing, geo, transit, push"]
    Agent["AI: agent, tools, prompts, RAG, rights, complaint, vision, map locate"]
    StaticData["Static data: airport packages, places, knowledge base, hotels, test flights"]
  end

  subgraph External["External"]
    Providers["Flight providers: AeroDataBox / AviationStack"]
    LLM["OpenAI-compatible gateway: glm-5.3-flash, deepseek-v4.1-flash, bge-m3"]
  end

  UI --> Store
  UI --> APIClient
  Map --> APIClient
  APIClient -->|HTTP /api| Routers
  Routers --> Services
  Routers --> Agent
  Services --> StaticData
  Services --> Providers
  Agent --> LLM
  Agent --> StaticData
```

**Design principle: the model proposes, the code verifies.** The LLM chooses tools and writes the sentence; source IDs, confidence, compensation amounts and complaint facts are decided by deterministic code. The passenger's PNR is never sent to the model.

### How the AI is constrained

| Concern | Handling |
| --- | --- |
| Facts about flights, places, rules | Tool calls only; the prompt forbids answering from model memory |
| Citations | IDs assigned server-side; citations the model was not given are dropped |
| Confidence | Lowered when data is stale; no sources means an explicit info-desk fallback |
| Legal amounts | Computed in Python from EU261/2004 distance and delay thresholds |
| Privacy | PNR excluded from the prompt |
| Complaints | Model sees `{{PASSENGER_NAME}}`, `{{PNR}}`, `{{AMOUNT}}`; output validated before use |
| Retrieval | Hybrid BM25 + embeddings with reciprocal rank fusion; embeddings cached in `embeddings.npz` |
| Demos | Optional `DEMO_MODE` answer cache; test flights are clearly labelled invented data |

Vision is used narrowly — read the text on a sign. Matching that text to a position is ordinary tested code, but a match is still an inference from a photo and can be wrong; the passenger can override the placement by hand.

---

## Technology stack

**Backend:** Python 3.11, FastAPI, Pydantic, httpx, zxing-cpp, PyMuPDF, NumPy, pytest, Docker.
**AI:** OpenAI-compatible hackathon gateway — `glm-5.3-flash` (chat and vision), `deepseek-v4.1-flash` (text fallback), `bge-m3` embeddings; hybrid BM25 + embedding retrieval.
**Maps and routing:** OpenStreetMap data, offline build scripts, MapLibre GL, custom Dijkstra routing over a multi-floor graph.
**Frontend:** Expo, React Native, Expo Router, TypeScript, Zustand, NativeWind (Tailwind), react-native-svg, React Native Web.
**Notifications:** Expo Push API, implemented in the backend.

---

## Repository structure

```
.
├── app/                        # Primary Expo / React Native app
│   ├── src/app/                # Expo Router screens (onboarding, scan, tabs, disruption, complaint, places)
│   ├── src/components/         # Map, ticket, chat, disruption views, locate sheets
│   ├── src/i18n/               # en, uk, hu, de
│   ├── src/api.ts              # Typed API client + mock mode
│   ├── src/store.ts            # Passenger context and navigation state
│   └── .env.example
├── backend/
│   ├── app/
│   │   ├── main.py             # FastAPI app, routers, static mounts, /health
│   │   ├── routers/            # ticket, flight, map, airport, route, places, ai, hotels, transit, push, demo
│   │   ├── ai/                 # agent, tools, prompts, RAG, rights, complaint, vision, map_locate
│   │   ├── services/           # flights, airport_graph, routing, geo, transit, push, flight_store
│   │   ├── models/schemas.py   # API contract
│   │   └── ai/knowledge/       # Airport documents + precomputed embeddings
│   ├── data/                   # Per-airport packages (BUD, MAD), places, hotels, test flights
│   ├── tools/                  # Offline map/sign generation, demo ticket generator
│   ├── scripts/                # Demo and evaluation scripts
│   ├── tests/                  # pytest suite
│   ├── web/map/                # MapLibre map assets
│   ├── run.sh                  # One-command backend startup
│   ├── requirements.txt
│   └── .env.example
├── frontend/                   # Earlier standalone map prototype (not the primary app)
├── docs/                       # Backend and map documentation
├── PRODUCT.md                  # Original product brief (pre-implementation)
├── DESIGN.md                   # Map, navigation, accessibility, localization design
├── DEVPOST.md                  # Hackathon submission write-up
└── render.yaml                 # Optional deployment configuration
```

---

## Getting started

### Prerequisites

- Python 3.11+
- Node.js 22.13+ and npm (Expo 58 supports `^22.13`, `^24.3`, `^26`, or `>=27`)
- A modern browser, or Expo Go on a phone for camera-based flows

### 1. Backend

```bash
cd backend
./run.sh
```

`run.sh` creates `.venv` if needed, installs dependencies, copies `.env.example` to `.env`, generates demo ticket artifacts, and starts the API on port 8000 with reload.

- Health: <http://localhost:8000/health>
- Interactive API docs: <http://localhost:8000/docs>

Run the test suite first, then start the server:

```bash
cd backend
./run.sh --dev
```

Manual start:

```bash
cd backend
python3 -m venv .venv
./.venv/bin/python -m pip install -r requirements-dev.txt
./.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

### 2. App

```bash
cd app
npm install
cp .env.example .env
npx expo start -c
```

Press `w` for the browser, or scan the QR code with Expo Go. Web only:

```bash
npx expo start --web -c
```

Checks:

```bash
cd app
npx tsc --noEmit
npm run lint
```

### 3. Environment variables

**`backend/.env`** — created from `backend/.env.example` by `run.sh`.

| Variable | Purpose |
| --- | --- |
| `FLIGHT_MODE` | `mock` (default) uses generated and test flights; `live` calls a real provider |
| `AERODATABOX_KEY` | AeroDataBox API key for live flight status |
| `AVIATIONSTACK_KEY` | AviationStack API key, alternative live provider |
| `BKK_GTFS_URL` | Public transport GTFS feed used by transit endpoints |
| `CACHE_TTL_SECONDS` | Flight response cache lifetime |
| `FLIGHT_STORE_PATH` | Where fetched live flights are persisted |
| `TICKET_YEAR` | Year assumed when a BCBP date has no year |
| `CORS_ORIGINS` | Allowed origins for the web app |
| `LLM_API_KEY` | Key for the OpenAI-compatible LLM gateway |
| `LLM_BASE_URL` | Base URL of that gateway |

`DEMO_MODE=1` additionally enables the cached AI demo answers. Never commit `.env`; only `.env.example` is tracked.

**`app/.env`** — copy from `app/.env.example`.

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_USE_MOCKS` | `true` uses bundled mock responses with no backend; `false` calls the real API |
| `EXPO_PUBLIC_API_URL` | Backend base URL — `http://localhost:8000` in a browser, or your machine's LAN IP for a phone |

Restart Expo with `-c` after changing these; `EXPO_PUBLIC_*` values are inlined at bundle time.

---

## Demo guide

### Test flights

These are **invented demo flights**, served from `backend/data/test_flights.json` in any flight mode and never requested from a provider.

| Flight | Route | Status | What it shows |
| --- | --- | --- | --- |
| `WR2345` | BUD → MAD | Scheduled, 20 Dec 2026, gate A3 | Normal departure; intra-Schengen, no routine border control |
| `WR1001` | BUD → BCN | Cancelled today, gate A2 | Cancellation, rights, care, hotels |
| `WR1002` | BUD → CDG | Delayed 2 hours today, gate A4 | Delay-related rights (compensation not guaranteed) |
| `WR1003` | BUD → LTN | Delayed 30 hours (non-Schengen), gate B2 | Long delay, passport control, care |
| `WR1004` | BUD → AMS | Departed yesterday, gate A1 | Missed-flight flow |
| `WR1005` | BUD → FCO | Cancelled yesterday, gate A3 | Past cancellation variant |

### Generate a scannable boarding pass

```bash
cd backend
./.venv/bin/python tools/gen_demo_ticket.py \
  --flight WR2345 --from BUD --to MAD --date 2026-12-20 --out test_wr2345
```

This writes a BCBP string and a PDF417 image into `backend/tools/out/` (git-ignored). Scan the image in the app, or parse the raw string:

```bash
curl -X POST http://localhost:8000/api/ticket/parse \
  -H 'Content-Type: application/json' \
  -d '{"raw":"<BCBP string from tools/out/test_wr2345.txt>"}'
```

### Switch a flight's state live

```bash
curl -X POST http://localhost:8000/api/demo/flight \
  -H 'Content-Type: application/json' \
  -d '{"flight_iata":"WR2345","status":"cancelled"}'
```

Reset all demo overrides between runs:

```bash
curl -X DELETE http://localhost:8000/api/demo/flight
```

List active overrides with `GET /api/demo/flight`.

### Mock mode

Set `EXPO_PUBLIC_USE_MOCKS=true` in `app/.env` to run the app with bundled mocks and no backend — useful for UI work, but sign recognition, chat and live flight status require the backend.

---

## Implemented, demo, and planned

### Implemented

- Ticket capture and parsing (scan, PDF, raw BCBP, manual flight number).
- Flight status with gate, terminal, countdown, delay and Schengen logic.
- Multi-floor routing with step-free mode; routes to gates, places and exits.
- Sign-photo localization with deterministic matching, candidates and manual fallback.
- Tool-calling assistant with server-assigned sources, confidence handling and actions.
- Hybrid retrieval over airport documents with local embeddings.
- EU261/2004 estimation in code; care guidance; PRM assistance card; hotels.
- Complaint drafting with placeholder and number validation.
- Arrival and departure transit guidance, including the 100E bus.
- Four UI languages.

### Demo-only

- Six invented test flights (`WR2345`, `WR1001`–`WR1005`) with controlled times and statuses.
- Live status switching via `POST /api/demo/flight`.
- Optional cached AI answers via `DEMO_MODE=1`.
- Bundle-time mock responses via `EXPO_PUBLIC_USE_MOCKS`.

### Backend-only or partial

- Push notifications: the API can register Expo tokens and send status messages, but the app does not yet request permission; tokens are held in memory.
- A second airport package (MAD) exists to prove the data format is airport-agnostic; BUD is the complete, demo-ready airport.

### Planned

- More airport packages through the existing offline pipeline.
- Real-time gate changes and security wait times in the same source-and-confidence model.
- Persistent push tokens, notification permission and per-flight subscriptions.
- Deeper accessibility: quieter routes, realistic walking speeds, clearer floor changes.
- Airline and airport integrations; more languages.

---

## Testing and evaluation

Roughly 280 pytest tests cover the API contract, routing, flight providers, ticket parsing, source and confidence rules, rights calculations and complaint safety.

Some integration tests require live provider keys or generated demo artifacts, so the suite is **not unconditionally green** in every environment. `./run.sh --dev` runs pytest before starting the server and exits on failure.

Evaluation and demo helpers:

```bash
cd backend
./.venv/bin/python scripts/eval_chat.py
./.venv/bin/python scripts/eval_vision.py
./.venv/bin/python scripts/demo_check.py
```

---

## Current limitations

- **One airport is complete.** BUD has a full multi-floor package; MAD validates the data format. Other airports are marked "in development"; flight status, rights and general rules still work.
- **Schematic geometry.** Floors, nodes and places derive from OpenStreetMap, not an official terminal survey. Routes are realistic but not centimetre-accurate, and venue data can lag reality.
- **No continuous indoor tracking.** Position comes from a sign photo or manual placement; there are no beacons or Wi-Fi positioning.
- **Compensation is an estimate,** generated from EU261/2004 rules for guidance; it is not legal advice and no claim is filed.
- **Live data needs keys.** Without `AERODATABOX_KEY` or `AVIATIONSTACK_KEY`, live flight mode is unavailable.
- **Localization coverage varies;** some newer strings may fall back to English.
- **No accessibility certification.** Step-free routing and PRM guidance are functionally implemented but not audited against WCAG or an airport standard.

---

## Data and attribution

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License (ODbL).
- Map rendering by [MapLibre GL](https://maplibre.org/).
- Airport documents, curated place data and demo flights are project data; demo flights are invented and not a real schedule.

## Documentation

- [DEVPOST.md](DEVPOST.md) — hackathon submission write-up.
- [PRODUCT.md](PRODUCT.md) — original product brief, written before implementation; superseded by this README.
- [DESIGN.md](DESIGN.md) — map, navigation, accessibility and localization decisions.
- [docs/backend.md](docs/backend.md) — backend structure and endpoints.
- [docs/map.md](docs/map.md) — map generation and routing.

## Disclaimer

Air Buddy is a hackathon project for the BUD passenger experience. It is not affiliated with or endorsed by Budapest Airport or any airline. Demo mode uses clearly labelled invented test flights; live flight data requires provider API keys. Compensation information is guidance based on EU261/2004, not legal advice.

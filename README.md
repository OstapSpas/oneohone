# BUD Buddy — "the airport that answers back"

Hackathon 2026 · Challenge #6 · Budapest Ferenc Liszt International Airport (BUD)

Full-stack implementation of BUD Buddy: scan your boarding pass, see your flight,
navigate the terminal map, and ask an AI assistant that answers with sources and
honest uncertainty.

## Stack

| Layer | Tech | Where |
|---|---|---|
| Client | **React Native 0.88 + Expo SDK 58** (TypeScript, custom navigation) | `frontend/` |
| Backend | Python 3.11+ / FastAPI, `zxing-cpp`, `networkx`, `httpx` | `backend/app/` |
| AI module | Gemini + RAG (BM25 + optional embeddings), vision | `backend/app/ai/` |
| Docs | task breakdown per role | `docs/` |

The client is a **native mobile app**, not a website. It also runs in the browser
through `expo export --platform web`, which is the fastest way to click through
the UI on a laptop.

## Structure

```
backend/
  requirements.txt
  .env.example
  run.sh                     # venv + deps + uvicorn
  data/                      # map/flight reference data (JSON)
    airports.json            IATA -> coords + Schengen flag
    nodes.json  edges.json   terminal walk graph
    places.json              POIs (category, node_id, hours, zone)
    hotels.json              static Overpass cache
    signs.json               signs for "Where am I?"
  tools/
    gen_demo_ticket.py       fake BCBP + PDF417 PNG
  app/
    main.py                  FastAPI app, CORS, /health
    config.py                .env (FLIGHT_MODE, API keys, CORS)
    models/schemas.py        shared API contract (section 6)
    routers/
      ticket.py    POST /api/ticket/parse
      flight.py    GET  /api/flight/{iata}
      demo.py      POST /api/demo/flight
      places.py    GET  /api/places
      route.py     GET  /api/route
      hotels.py    GET  /api/hotels
      transit.py   GET  /api/transit      (bonus F9)
      ai.py        POST /api/chat /api/locate, GET /api/rights, POST /api/complaint
    services/
      data.py      lazy JSON loading
      geo.py       haversine, opening hours (Europe/Budapest)
      bcbp.py      BCBP parser (IATA Res. 792) + zxing-cpp + pymupdf
      flights.py   mock / live AeroDataBox / TTL cache / demo override
      graph.py     networkx Dijkstra + zones + step hints
    ai/
      llm.py rag.py agent.py vision.py rights.py complaint.py knowledge/
frontend/                    Expo / React Native app
  app.json                   name, scheme, dark UI, extra.apiUrl
  .env.example               EXPO_PUBLIC_API_URL
  App.tsx                    screen switcher + bottom tab bar
  index.ts                   Expo entry point
  src/
    theme.ts                 colours, spacing, typography, shadows
    navigation.tsx           lightweight custom stack (no react-navigation)
    bcbp.ts                  client-side look at the raw BCBP string
    api/
      types.ts               mirrors backend/app/models/schemas.py
      client.ts              typed fetch wrapper + friendly errors
    state/
      AppContext.tsx         ticket / flight / chat state, AsyncStorage
    components/
      ui.tsx                 AppText, Card, Button, Chip, Badge, Loading…
      shared.tsx             ScreenHeader, FlightSummaryCard, TicketDetails…
    pages/                   10 screens
      HomeScreen  ScanScreen  FlightScreen  MapScreen  ChatScreen
      LocateScreen  TransitScreen  HotelsScreen  RightsScreen  ComplaintScreen
docs/
  backend.md                 backend API reference + how to run
```

## Run backend

```bash
cd backend
./run.sh
# http://127.0.0.1:8000/docs
```

Manual:

```bash
cd backend
python3 -m venv .venv
./.venv/bin/python -m pip install -r requirements.txt
cp .env.example .env            # FLIGHT_MODE=mock by default
./.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

## Run the app (Expo / React Native)

Requires Node 20+ (Node 24 is what RN 0.88 is tested against).

```bash
cd frontend
npm install
cp .env.example .env          # EXPO_PUBLIC_API_URL=http://127.0.0.1:8000
npx expo start
```

Then press `i` (iOS simulator), `a` (Android emulator) or scan the QR with
**Expo Go** on a physical phone.

### Point the app at the backend

`EXPO_PUBLIC_API_URL` is baked into the bundle, so set it before starting Expo.

| Where the app runs | Value |
|---|---|
| iOS simulator | `http://127.0.0.1:8000` |
| Android emulator | `http://10.0.2.2:8000` |
| Physical phone on the same Wi-Fi | `http://<your-LAN-IP>:8000`, e.g. `http://10.10.130.146:8000` |
| Physical phone over the internet | an HTTPS tunnel (ngrok / Cloudflare Tunnel) — iOS and Android block plain HTTP |

Find your LAN IP with `ipconfig getifaddr en0`.

### Run the app in a browser

Expo can produce a static web build — handy for demos and screenshots:

```bash
cd frontend
npx expo export --platform web --output-dir /tmp/bud-web
cd /tmp/bud-web && python3 -m http.server 8080
# open http://127.0.0.1:8080
```

Camera-dependent screens fall back to a manual/demo path on web, so the whole
flow stays clickable.

## Demo boarding pass (fake — never use a real one)

```bash
cd backend
./.venv/bin/python tools/gen_demo_ticket.py
# -> tools/out/demo_bcbp.txt  (raw BCBP string)
# -> tools/out/demo_bcbp.png  (PDF417 image for the camera)

curl -X POST localhost:8000/api/ticket/parse -F file=@tools/out/demo_bcbp.png
```

## One-command disruption for the live demo

```bash
curl -X POST localhost:8000/api/demo/flight \
     -H 'Content-Type: application/json' \
     -d '{"flight_iata":"W62269","status":"cancelled"}'
```

## How the AI stays honest

The backend never lets the LLM invent facts. **Code computes, the model only
polishes prose:**

- EU261 compensation (`250 / 400 / 600 €`), care entitlements and complaint
  amounts are derived from distance, delay and airport countries in
  `backend/app/ai/rights.py`.
- Chat answers are assembled from live airport data (places, opening hours,
  graph routes, flight status) in `backend/app/ai/agent.py`; RAG only adds
  supporting text and sources.
- `/api/locate` returns `confidence: "low"` with `node_id: null` when it cannot
  match a sign — it never guesses a gate.

**No `GEMINI_API_KEY` is required.** Without it `llm.available()` is `False`,
`/health` reports `"ai_mode": "fallback"`, and every endpoint still returns a
complete, demo-ready Ukrainian answer from deterministic templates and the six
knowledge-base documents in `backend/app/ai/knowledge/`.

## Tests

```bash
cd backend
./.venv/bin/python -m pip install -r requirements-dev.txt
./.venv/bin/python -m pytest -q      # 151 tests
```

## Responsibilities

- **Frontend** — Expo app: app shell, 10 screens, map, chat, camera flows (`frontend/src`)
- **Backend** — API, ticket parsing, flights, graph, data, deploy (`backend/app/{routers,services}`)
- **AI** — agent, RAG, vision, rights, complaint (`backend/app/ai`, `backend/app/routers/ai.py`)

## API contract

Canonical models live in [`backend/app/models/schemas.py`](backend/app/models/schemas.py)
(mirrors section 6 of the task README). All work happens in parallel against it.

Key endpoints: `/api/ticket/parse`, `/api/flight/{iata}`, `/api/demo/flight`,
`/api/places`, `/api/route`, `/api/hotels`, `/api/chat`, `/api/locate`,
`/api/rights`, `/api/complaint`, `/api/transit`.

## Rules

- 🔒 Never show a real boarding pass — it contains the passenger name and PNR.
- 🔑 Keys only in `.env` (gitignored).
- 📱 Test on a phone over HTTPS early (camera + geolocation need it).
- 🤖 Cache AI answers for demo questions (Gemini free tier is small).

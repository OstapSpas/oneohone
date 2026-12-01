# Air Buddy — developer notes

Detailed notes for people working on the code. For an overview, see the [main README](../README.md).

## Stack

| Layer | Tech | Where |
|---|---|---|
| Mobile app | React Native + Expo + TS, NativeWind, Expo Router | `app/` |
| Backend | Python 3.11+ / FastAPI, `zxing-cpp`, `networkx`, `httpx` | `backend/app/` |
| AI module | hackathon LLM gateway (glm-5.3-flash), hybrid RAG, function calling, vision | `backend/app/ai/` |
| Docs | task breakdown per role | `docs/` |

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
      llm.py           # single LLM interface (hackathon gateway, OpenAI-compatible)
      rag.py           # retrieve(query, k) over ai/knowledge/
      agent.py         # chat agent with function calling
      vision.py        # sign photo -> node_id
      rights.py        # EU261, deterministic
      complaint.py     # complaint letter
      knowledge/       # markdown docs with title + url
  web/map/                   MapLibre map page, served at /map/ (Front 2)
app/                         Expo app (Front 1): src/app screens, src/components, src/api.ts
frontend/                    Front 2 tooling: map editor (vite), OSM scripts; map/ -> backend/web/map
docs/
  backend.md                 backend API reference + how to run
  map.md  map-renderer.md    map data contract and the map page's window.app API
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

## Run everything locally (backend + AI + app)

```bash
# 1. backend + AI + map  (backend/.env: LLM_API_KEY, LLM_BASE_URL, FLIGHT_MODE, flight API keys)
cd backend && ./run.sh                       # http://localhost:8000/docs · map page: /map/?airport=BUD

# 2. app (front 1, Expo) in the browser, against the real backend
cd app && npm install
cp .env.example .env                         # EXPO_PUBLIC_USE_MOCKS=false, EXPO_PUBLIC_API_URL
npx expo start --web -c                      # http://localhost:8081
#    on a phone (Expo Go, same Wi-Fi): set EXPO_PUBLIC_API_URL to the laptop's LAN IP in app/.env,
#    then `npx expo start -c` and scan the QR code. Do not run Expo with CI=1 (no hot reload).

# 3. test flight that costs no flight-API requests: type WR2345 on onboarding (see below)

# 4. switch a flight's status (the app's ✕ → "Flight cancelled or delayed?" does the same)
curl -X POST localhost:8000/api/demo/flight -H 'Content-Type: application/json' \
     -d '{"flight_iata":"WR2345","status":"cancelled"}'
curl -X DELETE localhost:8000/api/demo/flight/WR2345      # back to the real status

# 5. AI demo checks against the running code
cd backend && python scripts/demo_check.py
```

App ↔ backend: `app/src/api.ts` is the only place that calls the backend. The Map tab shows the
backend's MapLibre page (`backend/web/map/index.html`) in a WebView on phones and in an `<iframe>`
on the web (`app/src/components/AirportMap.tsx` / `AirportMap.web.tsx`); gates and OSM places get a
route on the map, curated places that are not in the OSM package (info desks, cafés from bud.hu)
show walking minutes and steps from `/api/route`.

## Data accuracy (places shown on the map and quoted by the AI)

`backend/data/places.json` is checked against bud.hu with `python tools/apply_budhu_corrections.py`:
no pharmacy (bud.hu lists none), placeholder venues replaced by real bud.hu venues from the same
area with official hours, facilities named and timed as on bud.hu, every "bud.hu" place links to
its bud.hu page (`url`; enforced by `tests/test_data_integrity.py`). Unknown opening hours stay
empty — never invent "24/7". Map dots of replaced venues are approximate until Front 2 places them.

Flights: `FlightStatus` has optional `destination` and `schengen` (from the destination airport);
mock flights get a gate on the right pier (A = Schengen, B = non-Schengen, passport control).
The demo ticket BUD→LTN is **non-Schengen, Terminal 2B, €250**. The app's offline mocks
(`app/src/mocks/`) use BUD→MAD instead (Schengen, gate A12, €400).

## Demo boarding pass (fake — never use a real one)

```bash
cd backend
./.venv/bin/python tools/gen_demo_ticket.py
# -> tools/out/demo_bcbp.txt  (raw BCBP string)
# -> tools/out/demo_bcbp.png  (PDF417 image for the camera)

curl -X POST localhost:8000/api/ticket/parse -F file=@tools/out/demo_bcbp.png
```

## Test flight WR2345 (no API requests)

`WR2345` is an invented flight in `backend/data/test_flights.json`: **Budapest (BUD) → Madrid (MAD),
20 Dec 2026, departure 14:30, boarding 13:50, gate A3, terminal 2A** (Schengen). It is served from that
file in any `FLIGHT_MODE` and never requested from AeroDataBox / AviationStack, so testing costs no
flight-API quota (the AI chat still uses LLM tokens). Type `WR2345` on onboarding, or scan its ticket:

```bash
cd backend
./.venv/bin/python tools/gen_demo_ticket.py --flight WR2345 --from BUD --to MAD --date 2026-12-20 --out test_wr2345
# -> tools/out/test_wr2345.png (PDF417) and .txt (raw BCBP)

# switch its status like any demo flight
curl -X POST localhost:8000/api/demo/flight -H 'Content-Type: application/json' \
     -d '{"flight_iata":"WR2345","status":"delayed","delay_min":150}'
```

Disruption test flights (same file, also free). Their times are relative to the moment the backend
started (rounded to 5 min): restart the backend to move them to "now" again.

| Flight | Scenario | Route | Times (from backend start) | EU261 |
|---|---|---|---|---|
| `WR1001` | cancelled | BUD → BCN | was due in 3 h | €400 (1,522 km) |
| `WR1002` | delayed 2 h | BUD → CDG | due in 1 h 30, now +2 h | care (meals), no compensation |
| `WR1003` | delayed 30 h, non-Schengen (gate B2) | BUD → LTN | due in 1 h, now +30 h | €250 (1,491 km) |
| `WR1004` | yesterday, departed (missed) | BUD → AMS | 24 h ago | none |
| `WR1005` | yesterday, cancelled | BUD → FCO | 24 h ago | €250 (837 km) |

Add more stubs to `test_flights.json` the same way (fixed times like WR2345, or `departs_in_min`).

## One-command disruption for the live demo

```bash
curl -X POST localhost:8000/api/demo/flight \
     -H 'Content-Type: application/json' \
     -d '{"flight_iata":"W62269","status":"cancelled"}'
```

## Responsibilities

- **Frontend 1** — app shell, screens, chat UI (`app/`)
- **Frontend 2** — map page, routes, "Where am I?" (`backend/web/map/`, `frontend/`, `backend/data/airports/`)
- **Backend** — API, ticket parsing, flights, graph, data, deploy (`backend/app/{routers,services}`)
- **AI** — agent, RAG, vision, rights, complaint (`backend/app/ai`, `backend/app/routers/ai.py`)

## API contract

Canonical models live in [`backend/app/models/schemas.py`](../backend/app/models/schemas.py).
All work happens in parallel against it.

Key endpoints: `/api/ticket/parse`, `/api/flight/{iata}`, `/api/demo/flight`,
`/api/places`, `/api/route`, `/api/hotels`, `/api/chat`, `/api/locate`,
`/api/rights`, `/api/complaint`, `/api/transit`.

## Rules

- 🔒 Never show a real boarding pass — it contains the passenger name and PNR.
- 🔑 Keys only in `.env` (gitignored).
- 📱 Test on a phone over HTTPS early (camera + geolocation need it).
- 🤖 Record the AI demo cache before the pitch (`python scripts/demo_check.py --record`, then `DEMO_MODE=1`).

## AI knowledge base (RAG)

`backend/app/ai/knowledge/` holds markdown docs built from official sources
(bud.hu, EU 261/2004, EU 1107/2006, Your Europe). Each doc has `title` + `url` frontmatter,
used as the answer's source. `bud_venues.json` is a structured list of all restaurants and
shops with location and weekly opening hours (usable for `/api/places`).

```bash
cd backend
python scripts/build_knowledge.py   # re-scrape sources (stdlib only)
pytest -q tests                     # retrieval checks for the demo questions
```

Search: `from app.ai.rag import retrieve; retrieve("baggage storage", k=4)`
→ `[{text, title, url, score, similarity}]`. Hybrid: BM25 (exact terms) + `bge-m3`
embeddings (meaning, any language), merged by reciprocal rank fusion. Chunk vectors are
cached in `knowledge/embeddings.npz`; after rebuilding the corpus run `python -m app.ai.rag`.
Without the API it falls back to BM25.

## LLM (`backend/app/ai/llm.py`)

| Model | Use |
|---|---|
| `glm-5.3-flash` | chat, function calling, JSON, **vision** (main) |
| `deepseek-v4.1-flash` | text fallback on 429 / timeout / 5xx (no vision) |
| `bge-m3` | embeddings (1024-d, multilingual) |

`chat()`, `generate()`, `generate_vision()`, `embed()`; on failure raises `LLMUnavailable`
(show `llm.FRIENDLY_ERROR`). GLM is a reasoning model: we send `reasoning_effort="low"`
and a generous `max_tokens`.

## Chat agent (`POST /api/chat`)

`backend/app/ai/agent.py` — LLM with function calling. Tools (`app/ai/tools.py`): `get_flight`,
`find_places`, `route_to`, `search_knowledge`, `get_rights`, `find_hotels`, `write_complaint`,
`about_sources`. Prompt: `app/ai/prompts.py`.

- **Sources can't be invented:** every tool result gets an id (`S1`, `S2`…); the model cites ids,
  the server maps them to real `{title, url}` and drops unknown ids.
- **Actions come from tools:** `route_to` → `show_route`, `find_places` → `show_places`,
  cancelled / delayed ≥ 120 min → `open_screen: disruption`.
- **Confidence guard:** no cited source → `low` (+ route to the info counter); opening hours /
  flight status / mock data → at most `medium`.
- Last 6 history messages; LLM outage → friendly error in the user's language.

**Backend integration:** the agent calls Backend functions via `app/ai/backend_bridge.py`
(direct import, no HTTP). Implement them in `app/services/` with the names and signatures listed
in that file and they are picked up automatically; until then `app/ai/mocks.py` is used
(real bud.hu venues + demo flight W62269).

```bash
python scripts/eval_chat.py       # run the 8 demo questions against the live model
```

## "Where am I?" (`POST /api/locate`)

`backend/app/ai/vision.py`: the vision model reads all text on the photo, then **code** matches it
against `app/ai/signs.json` (rapidfuzz): single gate code → gate (high); shopfront / lounge name →
place (+ `place_id`); direction sign to both piers (`A1-A19` + `B1-B19`) → SkyCourt (medium);
building lettering → terminal; ambiguous ("WHSmith" ×5) or unknown → `node_id: null`, low.
`read_text` is always returned.

**`signs.json` is provisional** (56 gates from OpenStreetMap + bud.hu venues, lounges, landmarks;
`python scripts/build_signs.py`). Proposed `node_id` format: `gate_A12`, `terminal_2a`, `skycourt`,
`passport_control`, `place_<place_id>`. Front 2: send `{node_id, expected_texts}` for the real map
and replace the file.

```bash
python scripts/eval_vision.py   # 16 labelled Wikimedia Commons photos (tests/vision_photos)
```

## Passenger rights (`GET /api/rights?flight_iata=&lang=&prm=&notice_days=`)

`backend/app/ai/rights.py` — **computed by code, not by the LLM** (the LLM only translates the
finished text when `lang` ≠ `en`; a translation that changes any number is rejected).

- Distance: `flight.distance_km` from Backend, else great-circle from `app/ai/data/airports.json`
  (OurAirports, public domain, 4 000 airports with country).
- EU261: scope (Art. 3), compensation €250 / €400 / €600 (Art. 7(1), intra-EU rule), 50 % re-routing
  reduction (Art. 7(2)), cancellation notice rules (Art. 5), delay care thresholds 2 / 3 / 4 h and
  5 h refund (Art. 6), arrival delay ≥ 3 h compensation, refund / re-routing (Art. 8), care (Art. 9),
  extraordinary circumstances; `prm=true` adds EU 1107/2006 assistance and priority (Art. 11).
- Every line names its article; `sources[]` link to EUR-Lex. Wording: "you may be entitled to".
- 404 if the flight is unknown. The chat tool `get_rights` uses the same code.

Demo note: W62269 BUD→LTN is ~1 492 km → **€250**. For €400 use a destination over 1 500 km
(e.g. BCN 1 522 km, LIS 2 480 km).

## Complaint letter (`POST /api/complaint`)

`backend/app/ai/complaint.py`. Request: `{ticket, flight, lang, details?, letter_lang?="en"}`.
Response: `{subject, body, to_email, claim_url, explanation, compensation_eur}` (new fields optional).

- **Code builds the letter:** flight, route, date, legal basis (Art. 5/6/7/8/9, Sturgeon case law),
  numbered demands; the amount and Article 7(1)(a/b/c) come from `rights.assess()`.
- **LLM only polishes** the wording, writes it in `letter_lang`, weaves in the passenger's `details`
  and translates `explanation` into `lang`. It sees `{{PASSENGER_NAME}}`, `{{PNR}}`, `{{AMOUNT}}`
  placeholders — **personal data never reaches the LLM**. If the result drops a placeholder or changes
  any number, the deterministic template is used.
- `claim_url`: official claim forms (Wizz Air, Ryanair, LOT, Lufthansa, easyJet, Austrian). Airlines take
  EU261 claims via forms, not e-mail, so `to_email` stays `null` rather than invented.
- The chat tool `write_complaint` returns only status / amount / link to the model, never the letter.

## Demo mode (AI)

```bash
cd backend
python scripts/demo_check.py --record   # run the pitch demo scenario live, save answers -> app/ai/demo_cache.json
DEMO_MODE=1 uvicorn app.main:app        # serve recorded answers first: works even if the LLM gateway is down
python scripts/demo_check.py            # 15 checks: sources + confidence badges + actions for every step
```

- `app/ai/cache.py`: memory cache (15 min) for all AI calls + demo file (no TTL, `DEMO_MODE=1`).
  Keys include question, language, **live flight status**, location, needs and recent history, so
  switching the flight to `cancelled` never returns a stale answer. Outage messages are never cached.
- The demo file stores no personal data (complaint letters are cached with placeholders).
- Re-record after changing prompts, knowledge or the demo ticket. Opening hours in cached answers
  reflect the recording time.
- Hotels for disruption mode: `app/ai/data/hotels_osm.json` (OpenStreetMap, 10 hotels within 6 km)
  until Backend's `find_hotels` exists.

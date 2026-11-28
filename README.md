# BUD Buddy — "the airport that answers back"

Hackathon 2026 · Challenge #6 · Budapest Ferenc Liszt International Airport (BUD)

Full-stack implementation of the BUD Buddy PWA: scan your boarding pass, see your
flight, navigate the terminal map, and ask an AI assistant that answers with
sources and honest uncertainty.

## Stack

| Layer | Tech | Where |
|---|---|---|
| Frontend | React + Vite + TS, Tailwind, Leaflet (`CRS.Simple`) | `frontend/` |
| Backend | Python 3.11+ / FastAPI, `zxing-cpp`, `networkx`, `httpx` | `backend/app/` |
| AI module | Gemini + RAG, function calling, vision | `backend/app/ai/` |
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
      llm.py rag.py agent.py vision.py rights.py complaint.py knowledge/
frontend/
  public/  src/{assets,components,pages}/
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

## Responsibilities

- **Frontend 1** — app shell, screens, chat UI (`frontend/src/pages`)
- **Frontend 2** — map, routes, "Where am I?" (replaces `data/nodes.json`, `edges.json`, `places.json`)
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

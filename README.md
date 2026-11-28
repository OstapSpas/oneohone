# BUD Buddy – Airport Assistant

This repository contains the full-stack implementation of the **BUD Buddy** hackathon project.

- **Frontend**: React + Vite (PWA) – `frontend/`
- **Backend**: FastAPI – `backend/app/` (`routers/`, `models/`, `services/`)
- **AI module**: LLM agent, RAG, vision, EU261 rights, complaint – `backend/app/ai/`
- **Documentation**: `docs/`

## Structure

```
backend/
  requirements.txt
  .env.example
  app/
    main.py            # FastAPI app, includes routers under /api
    models/schemas.py  # shared API contract (pydantic)
    routers/           # HTTP endpoints (ai.py: /chat /locate /rights /complaint)
    services/          # backend logic: flight, places, route, hotels, ticket
    ai/
      llm.py           # single LLM interface (hackathon gateway, OpenAI-compatible)
      rag.py           # retrieve(query, k) over ai/knowledge/
      agent.py         # chat agent with function calling
      vision.py        # sign photo -> node_id
      rights.py        # EU261, deterministic
      complaint.py     # complaint letter
      knowledge/       # markdown docs with title + url
frontend/
  public/
  src/{assets,components,pages}/
docs/
```

## Run backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # set LLM_API_KEY and LLM_BASE_URL (hackathon gateway)
uvicorn app.main:app --reload
# http://localhost:8000/docs
```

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
python scripts/demo_check.py --record   # run the §8 demo scenario live, save answers -> app/ai/demo_cache.json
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

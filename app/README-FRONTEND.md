# BUD Buddy — Frontend Guide (for the backend developer)

This file explains how the mobile app works right now: how to run it, how the code is organised, how each screen works, what the app expects from the backend, and how to keep working on it. It is written so that you can paste it into your AI chat as context.

> **Status:** the frontend is built on branch `feature/Ostap-front1` and lives in the `app/` folder. Most data still comes from **mocks**. The goal of the next phase is to replace those mocks with real backend responses without changing the screens.
>
> Endpoint paths, field names and env variables below are taken from `src/api.ts`, `src/types.ts` and `src/store.ts`. If they ever disagree with this file, the code wins.

---

## 1. What the app is

**BUD Buddy** is a passenger assistant for **Budapest Airport (BUD), Terminal 2**. It was built for Hackathon 2026, challenge #6 "Ask the Airport".

The passenger adds a flight by scanning a boarding pass, uploading a PDF or typing a flight number. The app then:

- shows the flight, gate, boarding time and the way to the plane;
- tells the passenger what they can do with their free time (food, shops, toilets, assistance);
- reacts to problems: **delayed**, **cancelled** and **missed** flights, with EU passenger rights (EU 261/2004, EU 1107/2006 for reduced mobility);
- writes a ready complaint or compensation letter;
- answers any question in an **AI assistant chat**, showing sources and confidence.

All UI text is **English**. The assistant can answer in any language.

---

## 2. Quick start

```bash
git clone https://github.com/OstapSpas/oneohone.git
cd oneohone
git checkout feature/Ostap-front1
cd app
npm install
npx expo start -c
```

- Press **`w`** to open it in the browser (usually `http://localhost:8081/`).
- Or scan the QR code with **Expo Go** on a phone that is on the same Wi‑Fi.
- Always run commands **inside `app/`**. If you run `npx expo start` in the repo root, npx offers to install a different Expo version. That is wrong, so press Ctrl+C.
- If the app opens straight on `/flight`, a ticket is still saved in the browser. Press **✕ → Remove flight & exit**, or delete the `bud-buddy` key in Local Storage for `localhost:8081`.

### Environment

- Keys and the backend URL go in `app/.env`. This file is **git‑ignored** (by the root `.gitignore`) and must never be committed.
- `EXPO_PUBLIC_USE_MOCKS`: mock mode is **on by default**. Set `EXPO_PUBLIC_USE_MOCKS=false` to call the real backend.
- `EXPO_PUBLIC_API_URL`: the backend base URL. Default: `http://localhost:8000`.
- Restart with `npx expo start -c` after changing `.env`.

---

## 3. Tech stack

| Part | What we use |
|---|---|
| Framework | React Native + **Expo** (works in Expo Go) |
| Language | TypeScript |
| Navigation | **Expo Router**: files in `src/app/` are the routes |
| Styling | **NativeWind 4** (Tailwind 3 classes in `className`) |
| Colours | `src/colors.js`, the one source for colours. `tailwind.config.js` reads from it |
| State | **Zustand** (`src/store.ts`), saved on the device |
| Fonts | Inter and JetBrains Mono (`@expo-google-fonts/*`) |
| Icons and graphics | `react-native-svg` through our own `Icon` component |
| Other | `expo-blur` (sheet backgrounds), `expo-camera` (barcode scan), `expo-document-picker` (PDF upload), `expo-image-picker` (chat camera, receipts), `expo-clipboard`, `expo-web-browser` (source links) |
| Backend (yours) | Python **FastAPI** |
| Flight data | **AeroDataBox**, through the backend |

---

## 4. Folder structure

```
oneohone/
├── app/                          ← the mobile app (frontend)
│   ├── src/
│   │   ├── app/                  ← screens (Expo Router: file = route)
│   │   │   ├── _layout.tsx       ← root layout: fonts, stack navigator, status bar
│   │   │   ├── index.tsx         ← start: onboarding if no ticket, else the Flight tab
│   │   │   ├── onboarding.tsx    ← add your flight
│   │   │   ├── scan.tsx          ← boarding-pass camera
│   │   │   ├── disruption.tsx    ← "what to do + your rights"
│   │   │   ├── complaint.tsx     ← compensation letter
│   │   │   ├── places.tsx        ← "See all" list
│   │   │   └── (tabs)/           ← the 4 bottom tabs
│   │   │       ├── _layout.tsx   ← tab bar + flight refresh every 60 s
│   │   │       ├── flight.tsx    ← Flight tab
│   │   │       ├── next.tsx      ← What's next? tab
│   │   │       ├── map.tsx       ← Map tab (owned by Bohdan, do not change)
│   │   │       └── assistant.tsx ← AI assistant chat
│   │   ├── components/           ← reusable UI pieces
│   │   ├── mocks/                ← JSON mock data (flight, chat, rights, places, walk minutes…)
│   │   ├── api.ts                ← ALL backend calls + mock switch
│   │   ├── types.ts              ← shared TypeScript types (the data contract)
│   │   ├── store.ts              ← Zustand store (ticket, flight, mode, needs, chat…)
│   │   ├── flightState.ts        ← flight state + boarding phase logic
│   │   ├── places.ts             ← maps backend `Place` to app place cards (category → kind, walk minutes)
│   │   ├── placeFit.ts           ← "fits my time" logic
│   │   ├── placeSections.ts      ← search, filters and sections for "What's next?"
│   │   ├── useNow.ts             ← clock hook, ticks every 30 s for countdowns
│   │   ├── format.ts             ← time/date/duration formatting
│   │   ├── animation.ts          ← shared animation settings
│   │   └── colors.js             ← design colour tokens
│   ├── design-reference/         ← approved mockups (*.dc.html) + AI prompts
│   ├── CLAUDE.md / AGENTS.md     ← rules for AI coding agents in this folder
│   ├── tailwind.config.js, babel.config.js, metro.config.js, global.css
│   └── .env                      ← secrets (git-ignored)
├── backend/                      ← FastAPI (yours)
└── … (map work by Bohdan: app/src/components/AirportMap/, branch feature/Bohdan-front2)
```

**The most important files for you:** `src/api.ts`, `src/types.ts`, `src/mocks/` and `src/flightState.ts`. In short:

- `src/types.ts` says what the frontend expects;
- `src/mocks/` shows example responses;
- `src/api.ts` is where mock data is swapped for real calls.

---

## 5. Screens and navigation

### 5.1 Routes

| Route | Screen | What it does |
|---|---|---|
| `/` | `index.tsx` | Sends you to onboarding if no ticket is saved, otherwise to the Flight tab |
| `/onboarding` | Onboarding | Scan boarding pass / Upload PDF / type flight number |
| `/scan` | Scanner | Camera for the boarding-pass barcode |
| (sheet) | "Is this your flight?" | Bottom sheet with the ticket to confirm. Shows a status badge if the flight is not on time |
| `/(tabs)/flight` | Flight | The main screen. Changes by flight state (see 6) |
| `/(tabs)/next` | What's next? | Free-time planner: time bar, search, categories, place sections |
| `/(tabs)/map` | Map | Indoor map + routes (Bohdan) |
| `/(tabs)/assistant` | Assistant | AI chat with sources and confidence |
| `/disruption` | Disruption | Checklist, rights, care, PRM help, hotels, "Claim my €400" |
| `/complaint` | Complaint | Editable letter, add receipts, Copy, Open in Mail |
| `/places` | See all | Vertical list of one "What's next?" section |

### 5.2 Main flow

```
Onboarding ──(scan / PDF / number)──► "Is this your flight?" ──Yes──► Flight tab
                                                                    │
            ┌───────────────────────────────────────────────────────┤
            ▼                       ▼                    ▼          ▼
         ON TIME                 DELAYED             CANCELLED    MISSED
  smart button:              "Use my extra       "What should    "Route to
  I'm at the airport →        2h 25m" →           I do?" →        Wizz Air desk"
  Plan my time →             What's next?        Disruption →    "Add another
  Go to gate (Map)                               Complaint        flight"
```

The tabs are always reachable, so the user can jump anywhere at any time.

### 5.3 Tab bar

There are 4 tabs: **Flight · What's next? · Map · Assistant**. The active tab has a soft blue pill. There is no raised centre button.

---

## 6. Flight logic (`src/flightState.ts`)

### 6.1 Four flight states

`getFlightState(flight, boarded)` returns one of these. Rules are checked **in this order**:

| # | Rule | State | View |
|---|---|---|---|
| 1 | AeroDataBox status is `Canceled` (or `cancelled`) | `cancelled` | `CancelledView`: red banner, "What should I do?" |
| 2 | Status is `Departed` / `EnRoute` / `Landed` / `Arrived` **and** the user did not say "I'm on board" | `missed` | `MissedView`: grey, honest "usually no compensation", route to airline desk |
| 3 | `estimated_dep − scheduled_dep > 15 min` (`DELAY_THRESHOLD_MIN`) | `delayed` | `DelayedView`: orange, new time, free-meal hint |
| 4 | Otherwise | `on_time` | `OnTimeView` |

- **"Did you board?" question.** We have no geolocation, so the app cannot know whether the user is on the plane. When the status first becomes `Departed`, a sheet asks "Did you board W6 2269?".
  - **Yes** saves `boarded: true`. The view stays on time and shows "HAVE A GOOD FLIGHT ✈".
  - **No** switches to `missed`.
  - While the sheet is open, `OnTimeView` stays underneath.
- **Scanning an old boarding pass** for a flight that already departed opens `MissedView` directly, without the question.

### 6.2 Boarding phases (the smart button in `OnTimeView`)

`getBoardingPhase(...)` uses `GATE_PHASE_MIN = 40`.

| Phase | Condition | Main button | Goes to |
|---|---|---|---|
| 1 | User has not tapped "I'm at the airport" | **I'm at the airport** | sets `atAirport: true` → What's next? |
| 2 | `atAirport` and more than 40 min to boarding | **Plan my time · 1h 20m** | What's next? |
| 3 | 40 min or less to boarding | **Go to gate A12 · 7 min** (blue, glowing) | Map tab |

The yellow **A12** plate and the **Gate** step are always pressable and open the Map tab.

### 6.3 "Fits my time" (`src/placeFit.ts`)

```
totalMinutes = walkMinutes × 2 + VISIT_MINUTES[kind]
fits   → totalMinutes ≤ freeMinutes
tight  → totalMinutes ≤ freeMinutes + 10
no     → hidden when the "Fits my time" filter is on
```

`freeMinutes` is the blue "EAT & RELAX" part of the time bar.

`VISIT_MINUTES` values: food 35, coffee 15, shop 15, pharmacy 10, wc 5, assist 10, lounge 40, kids 20, charge 5, bakery 8.

---

## 7. State (`src/store.ts`, Zustand)

Main fields:

| Field | Meaning |
|---|---|
| `ticket` | The confirmed ticket (`Ticket`), or `null`. No ticket → onboarding |
| `flight` | The current flight (`FlightStatus`), or `null`. Fetched again by `refreshFlight()` |
| `mode` | `"home" \| "airport" \| "delayed" \| "disruption"` |
| `reportedStatus` + `reportFlightStatus()` | Demo override of the flight state (`"delayed" \| "cancelled" \| "missed"`) |
| `boarded` | `null` = not asked, `true` / `false` = answer to "Did you board?" |
| `atAirport` | `true` after "I'm at the airport" |
| `locationNode` | The user's current map node, or `null` (start: `skycourt`) |
| `needs` | `Need[]`: `"wheelchair" \| "kids" \| "pet" \| "luggage"`. `wheelchair` drives the PRM card and the step-free filter |
| `chat` + `askBuddy()` / `clearChat()` | Assistant history |

The store is saved on the device under the key `bud-buddy`: AsyncStorage on the phone, localStorage on the web. Saved fields: `ticket`, `atAirport`, `boarded`, `locationNode`, `needs`, `lang`, `chat`, `mode`. The `flight` is not saved and is fetched again on start.

---

## 8. Data contract — what the frontend needs from the backend

`src/types.ts` is the source of truth. Below is what the screens use today. **Optional** fields are ones the UI can live without.

### 8.1 Flight (`FlightStatus`)

Endpoint: `GET /api/flight/{flight_iata}?date=YYYY-MM-DD`. Mock: `src/mocks/flight.json`.

| Field | Type | Needed for | Notes |
|---|---|---|---|
| `flight_iata` | string | everywhere | e.g. `"W62269"`, shown as `W6 2269` |
| `status` | string | flight state | **Raw AeroDataBox status** (`Expected`, `Delayed`, `Canceled`, `Departed`, `EnRoute`, `Landed`, `Arrived`…). The frontend maps it. Lower-case `scheduled` / `delayed` / `cancelled` / `departed` also work |
| `scheduled_dep` | ISO datetime | ticket, delay | AeroDataBox `departure.scheduledTime` |
| `estimated_dep` | ISO datetime, optional | delay | `departure.revisedTime` or `predictedTime` |
| `actual_dep` | ISO datetime, optional | missed screen | `departure.runwayTime` / revised after take-off |
| `scheduled_arr` | ISO datetime, optional | ticket "arrives" | **needed**, currently mocked |
| `estimated_arr` | ISO datetime, optional | delayed ticket | |
| `delay_min` | number, optional | delay text, complaint letter | |
| `terminal` | string, optional | ticket | `"2A"` |
| `gate` | string, optional | ticket, routes | `"A12"` |
| `boarding_start` | ISO datetime, optional | countdown, phases | **AeroDataBox does not provide it.** Please calculate it, e.g. departure − 40 min |
| `distance_km` | number, optional | compensation band (EU 261 Art. 7) | `1975` for BUD → MAD |
| `updated_at` | ISO datetime | "UPDATED 2 MIN AGO" | when you last fetched AeroDataBox |
| `source` | string | source line | `"AeroDataBox"` (mock: `"mock"`) |

The airline, route and seat are not in `FlightStatus`. They come from the `Ticket` (`passenger_name`, `pnr`, `flight_iata`, `airline_iata`, `from`, `to`, `date`, `seat`, `schengen`). Mock: `src/mocks/ticket.json`.

**Privacy rule:** never send or show the real PNR or ticket number in the UI. Show it masked, like `AB****`. The complaint letter keeps `[PNR]` as a placeholder that the user fills in.

**Refresh:** while any tab is open, `src/app/(tabs)/_layout.tsx` asks for the status again every 60 s, so a cancellation or delay appears on its own.

### 8.2 Adding a flight

- **Type number:** flight number → `GET /api/flight/{flight_iata}` → `FlightStatus`. The app builds the `Ticket` from it.
- **Scan boarding pass:** the camera reads the barcode (PDF417, Aztec or QR) and sends the raw text, not decoded, to `POST /api/ticket/parse-raw` with body `{ "raw": "..." }` → `Ticket`. The backend decodes the BCBP.
- **Upload PDF:** PDF or image → `POST /api/ticket/parse` (multipart, field `file`) → `Ticket`.

After any of these, the "Is this your flight?" sheet calls `GET /api/flight/{flight_iata}?date=...` for the `FlightStatus`.

### 8.3 Places for "What's next?" (`Place`)

Endpoint: `GET /api/places?category=...` (category optional). Mock: `src/mocks/places.json`.

| Field | Type | Notes |
|---|---|---|
| `id`, `name` | string | real names replace the `[Café]` placeholders |
| `category` | `food \| cafe \| shop \| pharmacy \| toilet \| prm_assist \| lounge \| kids \| charge \| bakery` (+ `gate`, `info`, `atm`, … for the map) | `src/places.ts` maps it to the card kinds `food \| coffee \| shop \| pharmacy \| wc \| assist \| lounge \| kids \| charge \| bakery`. Other categories are not shown on "What's next?" |
| `node_id`, `x`, `y`, `floor`, `zone`, `source` | required | used by the map and routes |
| `walk_minutes` | number, optional | from the user's current zone. If missing, the app asks `GET /api/route?from=...&to=...&accessible=...` and uses `Route.minutes` |
| `hours` | `"04:30-21:00"` or `"24/7"`, optional | the card shows "OPEN TIL 21:00" and the "Open now" filter uses it |
| `accessible` | boolean, optional | step-free: purple "STEP-FREE" and the "Step-free" filter |
| `on_route_to_gate` | boolean, optional | for the "On your way to A12" section |
| `note` | string, optional | short mono line on the card, shown instead of the hours |
| `price_level` | 1–3, optional | "€ Budget" filter keeps 1 or empty |

Mock walking times are in `src/mocks/walkMinutes.json`: `gate_a12: 7`, `info_sky: 4`. The mock `GET /api/route` uses them first, then `walk_minutes`, then the map distance.

### 8.4 Assistant chat

Endpoint: `POST /api/chat`. Mock: `src/mocks/chat.json` (replies matched by keywords).

**Request** (`ChatRequest`): `message`, `lang`, `ticket`, `flight`, `location_node`, `needs`, and `history` (the last 10 messages as `{ role, content }`).

**Response** (`ChatResponse` in `types.ts`; the store turns it into a `UiChatMessage`):

| Field | Meaning |
|---|---|
| `answer` | Markdown text. Numbered steps render as steps. Stored as `content` in the chat |
| `sources[]` | `{ title, url }`, shown as chips like `BUD.HU · SERVICES ↗` |
| `confidence` | `high` / `medium` / `low` |
| `actions[]` | `{ type: "show_route", to_place_id }`, `{ type: "show_places", place_ids }` or `{ type: "open_screen", screen: "flight" \| "disruption" \| "map" }` → a button under the answer |

If `open_screen` names a screen the app does not handle, it falls back to the Flight tab.

The camera in the chat sends the photo to `POST /api/locate` (multipart, field `file`) and expects a `LocateResponse` (`node_id`, `place_id`, `read_text`, `confidence`). If `node_id` comes back, it becomes the user's `locationNode`. Mock: `src/mocks/locate.json`. A photo inside the chat request is not supported yet. **Agree with the AI developer whether `/api/locate` stays.**

### 8.5 Rights (Disruption screen)

Endpoint: `GET /api/rights?flight_iata=...` (`RightsResponse`). `src/mocks/rights.json` shows the shape:

- `summary`: one short sentence;
- `compensation_eur`: the amount (EU 261 Art. 7), optional. The distance band text comes from `FlightStatus.distance_km`;
- `care[]`: care items (Art. 9);
- `conditions[]`: when compensation applies, including the "extraordinary circumstances" rule;
- `sources[]`: EUR-Lex, Your Europe.

The rebook-or-refund choice (Art. 8), the "bad weather or a strike" warning and the confidence line are fixed text on the screen. The cause of a cancellation is usually unknown, so confidence stays **MEDIUM** until the cause is known.

The same screen also uses `GET /api/hotels?max_km=10&limit=5` (`Hotel[]`, mock `src/mocks/hotels.json`) and `GET /api/route` to the airline desk. The Complaint screen uses `POST /api/complaint` (`ComplaintRequest` → `{ subject, body, to_email }`).

---

## 9. Mock mode and demo switches

In mock mode the app runs fully without the backend. **Use these for the demo:**

| What | How |
|---|---|
| Force cancelled / delayed / missed | **✕** (top-right on Flight) → small link **"FLIGHT CANCELLED OR DELAYED?"** → choose an option |
| Remove flight / log out | **✕** → **Remove flight & exit** |
| Old boarding pass (already departed) | type flight number **`W6 0000`** on onboarding |
| Switch boarding phase 2 ↔ 3 | tap the **"… TO BOARDING"** label in "Your way to the plane" (80 min ↔ 25 min) |
| Times | mock boarding = app start + 80 min, so countdowns always look alive |

---

## 10. Design system (short)

- **Approved mockups:** `app/design-reference/*.dc.html`. Open them in a browser. These HTML files are pictures to copy, **not code to reuse**.
- **Colours** (`src/colors.js`):
  - background `#F2F0EB`, cards `#FFFFFF`, ink `#161616`, lines `#E2DED6`, muted `#6F6B63`;
  - blue `#2557F5` / `#1A3FC2` / `#B8CBFF` / `#EAF0FF`;
  - gate yellow `#FFD23F`;
  - red (cancelled), orange (delayed), green (on time / fits), grey (missed), purple (PRM / step-free).
- **Fonts:** Inter for text. JetBrains Mono for small UPPERCASE labels with letter spacing (`MY FLIGHT · SAT 28 NOV`).
- **Layered buttons:** two coloured layers under each main button that "press in" when tapped. Variants: `blue`, `ink`, `red`, `orange`, `white`, `soft`, `dark` (+ `glow`).
- **Animations:** short and light. Staggered fade-up (`FadeInUp`), pulsing dots (`Ping`), growing bars.

---

## 11. Rules for working in this repo

1. **Branches:** frontend = `feature/Ostap-front1` (Ostap), map = `feature/Bohdan-front2` (Bohdan). Backend works in `backend/` on its own branch (`feature/backend`).
2. Frontend changes stay inside `app/`. Do not edit `app/src/app/(tabs)/map.tsx` or the map folder `app/src/components/AirportMap/` without Bohdan.
3. **No code comments** in frontend code. Simple, junior-readable code.
4. All UI text in **English**.
5. Secrets only in `.env`, never in git.
6. Never show a real PNR or ticket number.
7. **Contract changes:** if you change a response shape, update `src/types.ts` and the matching file in `src/mocks/` in the same PR. Then both sides keep working.
8. **Adding a new field:** make it optional first, so the app does not break on old responses.

---

## 12. How to continue (backend side)

1. Read `src/types.ts`, `src/api.ts` and `src/mocks/`. They define exactly what to return.
2. Implement or adjust the endpoints so their responses match the mocks.
3. Set `EXPO_PUBLIC_USE_MOCKS=false` in `app/.env` to send every call to `EXPO_PUBLIC_API_URL`. To test one call at a time, skip the `if (USE_MOCKS)` branch of just that function in `src/api.ts` (locally, do not commit it), then test it in the browser.
4. Priority list:
   1. `FlightStatus` with raw `status`, `scheduled_dep`, `estimated_dep`, `actual_dep`, **`scheduled_arr`**, `estimated_arr`, `delay_min`, `gate`, `terminal`, **`boarding_start`** (calculated), `distance_km`, `updated_at`.
   2. Flight lookup by number + date (`GET /api/flight/{flight_iata}`), plus boarding pass (BCBP, `POST /api/ticket/parse-raw`) and PDF parsing (`POST /api/ticket/parse`).
   3. Places with the fields from 8.3, or at least real names, categories and opening hours.
   4. Chat answers with `sources`, `confidence` and `actions`.
   5. Rights data (amount by distance) and an airline complaints address per airline.
   6. Decide how the chat camera works. The app already calls `POST /api/locate`; the other option is a photo in the chat request.
5. CORS: the web build runs on `http://localhost:8081`, so allow it during development.

---

## 13. Using an AI chat with this repo

- Give your AI this file, plus `app/CLAUDE.md` and `src/types.ts`.
- `app/design-reference/PROMPT.md`, `PROMPT-2.md` and `PROMPT-3.md` are the exact tasks the frontend AI agent (Claude Code) followed. They describe every screen in detail.
- Ask your AI to **check its answer against `src/types.ts` and `src/mocks/`** before changing any response shape.

---

## 14. Open questions

- [ ] `boarding_start`: what rule to use (fixed −40 min, or per airline)?
- [ ] Airline complaints email: data source per airline.
- [ ] Places: where the real POI data comes from (BUD website, OpenStreetMap, manual list).
- [ ] Walking minutes: from Bohdan's map routes or a fixed table per zone.
- [ ] Chat photo: keep `/api/locate` (used now) or switch to a chat attachment.
- [ ] How often the Flight tab polls, and AeroDataBox rate limits (do we need caching in the backend?).

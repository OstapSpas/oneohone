# Task 4: airport by geolocation, arrival phase, photo navigation

Branch: `feature/Ostap-front1`. Check it with `git branch --show-current`.

Rules (same as `app/CLAUDE.md`):
- no code comments;
- simple, junior-readable code;
- all UI text in English;
- commit after each step;
- **do not push**;
- do not run `npx expo start`, only `npx tsc --noEmit`;
- no new mocks: use the real backend.

## Step 0: bring in main (required)

`main` has the real backend connection, the new map (`AirportMap`, `mapBridge`) and the backend endpoints this task needs. My branch has newer UI work. Merge them first:

```
git merge main
```

There will be conflicts in these 9 files:

- `app/src/api.ts`
- `app/src/types.ts`
- `app/src/store.ts`
- `app/src/app/(tabs)/next.tsx`
- `app/src/app/(tabs)/map.tsx`
- `app/src/app/places.tsx`
- `app/src/places.ts`
- `app/src/components/OnTimeView.tsx`
- `app/src/components/ConfirmFlightSheet.tsx`

Resolve them like this:

- **From main, keep:** all real backend calls and data mapping, backend type fields, the map (`map.tsx`, `AirportMap*`, `mapBridge`, `MapStatus`), and the backend boarding-time switch.
- **From my branch, keep:**
  - the new What's next screen (search, filters, categories, place sections, `PlaceCard`, `placeFit`, `places.tsx` "See all");
  - the boarding question;
  - the ✕ / `RemoveFlightPopup` on all flight states;
  - no "Enter manually" on `ConfirmFlightSheet`;
  - the onboarding flight-row fix;
  - `README-FRONTEND.md`.
- My UI must use main's real API data. Map backend place fields into my `Place` type.
- Remove all conflict markers, get `npx tsc --noEmit` to zero errors, then `git add` and `git commit`.

## Step 1: learn the backend

Read these before writing any code:

- `backend/app/main.py`
- `backend/app/routers/*.py`, especially `airport.py`, `map.py`, `route.py`, `ai.py`, `flight.py`, `ticket.py`
- `backend/app/models/schemas.py`
- `docs/backend.md`
- `docs/map.md`

Find the real paths and the request/response shapes for:

- `/api/airports/detect`
- `…/navigate`
- `/api/airport/{IATA}/locate`
- `/api/chat`
- the route endpoint

Use only what the backend really returns. If an endpoint from this plan does not exist, stop and tell me. Do not invent it.

## F1-1. Airport by geolocation

- Ask for location permission on onboarding (`expo-location`). Use one friendly line, and keep a "Not now" option.
- Call `/api/airports/detect` with the coordinates:
  - on app start;
  - when the app comes back from the background (`AppState`);
  - every 5 minutes while the app is open.
- Store `airport { iata, name, hasMap }` and `atAirport` in the store.
- "I'm at the airport" stays as the fallback when there is no permission or detection fails.
- **Done when:** with coordinates inside the BUD terminal, the app switches to airport mode by itself, without the button.

## F1-2. Trip phase: departure / arrival

- `phase = "arrived"` when one of these is true:
  - the detected airport equals `ticket.to` and `atAirport` is true;
  - the flight status is `Landed` or `Arrived`.
- Otherwise `phase = "departure"`.
- In the `arrived` phase, the Flight tab shows:
  - the title "Welcome to {city}";
  - no boarding countdown and no "Your way to the plane" steps;
  - the main button "To the nearest exit · N min", which opens Map with `destination = "exit"`.
- **Done when:** with Barajas coordinates and a BUD→MAD ticket, the exit button is shown instead of the gate button.

## F1-3. Navigation state in the store

```ts
navigation: {
  airport: string
  destination: { type: "place" | "gate" | "exit"; id?: string } | null
  position: { nodeId: string; lat: number; lon: number; floor: number; source: "photo" | "tap" | "candidate"; at: number } | null
  route: Route | null
}
```

- A position older than 10 minutes counts as stale. Put the 10 minutes in one constant.

## F1-4. Flow: where to → photo → route

1. **Every entry point opens Map with a `destination`:**
   - the gate plate, the gate step and the "Go to gate" button;
   - a place card in What's next;
   - an action button under an AI answer;
   - a tap on a place on the map.
2. **If there is no fresh position,** open the bottom sheet "Where are you?" with three options:
   - main button: **📷 Take a photo of a sign**;
   - text button: **Tap the map instead**;
   - text button: **Use last position (N min ago)**. Show it only when an old position exists.
3. **Camera.** It opens full screen with the hint "Point at a gate number, shop name or direction sign". Take the photo and send it to `POST …/navigate`.
4. **Result, by the confidence the backend returns:**
   - **high:** a short toast "You're at A18", and the route draws at once;
   - **medium:** a sheet "Are you near SkyCourt?" with the buttons Yes / Retake / Pick on map;
   - **candidates:** a sheet "Which one?" with a list, with the candidate points highlighted on the map;
   - **low:** a sheet "Couldn't read a sign" that shows `read_text`, with the buttons Retake / Tap the map.
5. **Under an active route,** the main button is **📷 I'm lost — update**. It takes a new photo with `near` = the current position and rebuilds the route. The map also always has a camera FAB, **📷 Where am I?**, even without a route.

## F1-5. Map for the current airport

- Map opens with `airport` = the detected IATA. Use BUD when nothing is detected.
- If `hasMap` is false, show "No map for {city} yet" with a button to the AI chat.
- If the backend returns a text route to the exit for that airport, show it as a step list.

## F1-6. Chat

- Send `airport` with every `/api/chat` request.
- The chat camera button: when the current airport has a map, call `/api/airport/{IATA}/locate` and update `navigation.position`.

## F1-7. Bugs

- If the backend is unreachable, screens must not crash with an uncaught "Failed to fetch". Show a small "Can't reach the server · Retry" message instead.
- Fix any other bug you find on the way, and list each one in the report.

## Check and report

1. Run `npx tsc --noEmit` and get zero errors. Commit after each F1 step.
2. Write a short report in Ukrainian:
   - how you resolved each conflict file;
   - which endpoints you used (real paths);
   - what is done and what is not, per F1 step;
   - how I can test it in the browser, including how to fake the location: Chrome DevTools → ⋮ → More tools → **Sensors** → Location. BUD is about 47.4369, 19.2556; Madrid-Barajas is about 40.4936, -3.5668;
   - which backend endpoints are missing, if any.
3. Remind me that nothing was pushed.

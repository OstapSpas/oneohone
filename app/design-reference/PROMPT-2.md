# Task 2: flight states + smart button

Same project, same branch `feature/Ostap-front1`, same rules as `app/design-reference/PROMPT.md` and `app/CLAUDE.md`:
- change only files in `app/`;
- no code comments, simple junior-readable code;
- all UI text in English;
- commit after each step, do not push;
- do not run `npx expo start` (it is already running), only `npx tsc --noEmit`.

The new or updated mockups in `app/design-reference/` are:
- `Flight.dc.html` (updated)
- `FlightPlan.dc.html` (new)
- `FlightGate.dc.html` (new)
- `FlightMissed.dc.html` (new)
- `FlightDelayed.dc.html` (updated)
- `FlightCancelled.dc.html` (updated)

Match them exactly. Links with `href="#"` on the map / gate / desk route mean: open the existing Map tab route. Do not build any map screen and do not touch the map code. Do not add geolocation.

## Step 1 — four flight states

The Flight tab shows one of four views:

| State | View | Mockup |
|---|---|---|
| `on_time` | OnTimeView | `Flight.dc.html` / `FlightPlan.dc.html` / `FlightGate.dc.html` |
| `delayed` | DelayedView | `FlightDelayed.dc.html` |
| `cancelled` | CancelledView | `FlightCancelled.dc.html` |
| `missed` | MissedView (new) | `FlightMissed.dc.html` |

Write one small pure function, for example `getFlightState(flight, now, boarded)` in `src/flightState.ts`, which follows these rules in this order:

1. AeroDataBox status `Canceled` → `cancelled`.
2. Status `Departed`, `EnRoute`, `Landed` or `Arrived`, and the user did NOT say "I'm on board" → `missed`.
3. Estimated departure is more than 15 minutes later than scheduled departure → `delayed`.
4. Otherwise → `on_time`.

Use this one function everywhere. Do not repeat the rules in screens.

## Step 2 — the "I'm on board" question

Without geolocation the app cannot know whether the user is on the plane. So:

- When the status first becomes `Departed`/`EnRoute` and the app is open, show a small bottom sheet "Did you board W6 2269?" with two buttons:
  - "Yes, I'm on board" → save `boarded: true` in the store. The flight stays `on_time`, and the button area shows the mono text "HAVE A GOOD FLIGHT ✈".
  - "No, I missed it" → `missed`.
- Ask only once per flight. Save the answer in the store.

## Step 3 — MissedView

Build it from `FlightMissed.dc.html`:
- dark grey layered banner "Your flight has already left";
- grey `DEPARTED` badge;
- ticket with the plane flying away;
- honest text and the info box about no compensation, with the link to the Assistant;
- ink layered button "Route to Wizz Air desk · 4 min" (opens the Map tab);
- white layered button "Add another flight" (clears the flight and goes to onboarding).

## Step 4 — scanning an old boarding pass

On the "Is this your flight?" sheet, show the status badge on the ticket (CANCELLED, DELAYED or DEPARTED) when it is not on time. After the user confirms, open the Flight tab in the right state. A scanned flight that already departed opens MissedView directly. Do not ask "Did you board?" in this case.

## Step 5 — smart main button (OnTimeView)

The main button below "Your way to the plane" changes by phase:

| Phase | Condition | Button | Goes to | Mockup |
|---|---|---|---|---|
| 1 | user has not tapped "I'm at the airport" yet | ink "I'm at the airport" | sets `atAirport: true` in the store, then opens What's next? | `Flight.dc.html` |
| 2 | `atAirport` and more than 40 min to boarding | green mono line "YOU'RE AT BUD · SKYCOURT" + ink "Plan my time · 1h 20m" (real countdown) | What's next? | `FlightPlan.dc.html` |
| 3 | 40 min or less to boarding (any `atAirport`) | orange mono line "TIME TO HEAD TO YOUR GATE" + blue layered glowing "Go to gate A12 · 7 min" | Map tab | `FlightGate.dc.html` |

Also in phase 3:
- the steps are Check-in DONE, Security DONE and Gate (current, pulsing), and the progress line is at 2/3;
- the right label is orange "25M TO BOARDING" (real countdown);
- the yellow A12 plate gets the pulsing ring.

Put the 40-minute threshold in one constant.

## Step 6 — clickable gate

In all three phases, the yellow "A12 ›" plate and the "Gate A12" step are pressable and open the Map tab. Gate number and walking minutes come from the flight data / mocks, not hardcoded.

## Step 7 — demo switches

1. The "What happened?" sheet (✕ popup → "FLIGHT CANCELLED OR DELAYED?") has three options, as in `Flight.dc.html`: "It's cancelled", "It's delayed or moved", "I missed it". Each one forces that state in the store.
2. In mock mode, boarding time is set relative to app start (now + 80 min), so phase 2 is visible. Tapping the "… TO BOARDING" label in "Your way to the plane" switches mock boarding to now + 25 min (phase 3) and back. Only in mock mode.

## Step 8 — check and report

1. `npx tsc --noEmit` with zero errors, then commit.
2. Write a short report in Ukrainian:
   - which files you changed or created;
   - which AeroDataBox fields you need from the backend (status string, scheduled/estimated departure, actual departure time);
   - anything you could not match.
   Remind me that nothing was pushed.

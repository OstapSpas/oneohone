# Task: implement the approved BUD Buddy redesign

You are working in the repo `oneohone`, on branch `feature/Ostap-front1`. The app is in `app/` (React Native + Expo + TypeScript + Expo Router + NativeWind + Zustand). Screens live in `app/src/app/`.

The folder `app/design-reference/` holds the approved mockups as `.dc.html` files. They are HTML/CSS mockups, NOT code to copy. Open each one, read the layout, colors, texts, spacing and animations, and rebuild them as React Native screens that look the same.

## Hard rules

1. Work only on branch `feature/Ostap-front1`. Check with `git branch --show-current` first.
2. Change files only inside `app/`. Never touch `backend/`, `frontend/` or the `AirportMap` folder. The Map tab belongs to another developer: keep its route and just link to it.
3. **No code comments at all.**
4. Write simple, junior-readable code: small components, clear names, no clever tricks.
5. All UI text in **English**, exactly as in the mockups.
6. Never show a real ticket number or PNR. Mask it like `AB****`.
7. Keys only in `.env`; `.env` must be in `.gitignore`.
8. Commit after each finished step with a clear message. **Do not push.**
9. Do not break existing API calls, types or the Zustand store. Re-use them. If the mockup needs data the API does not have yet, add an optional field to the frontend type, use mock data for it, and list it in your final report.

## Step 0 — read first

1. Read `app/` structure, `package.json`, the current screens, the store, API types and the tab layout.
2. Open every file in `app/design-reference/`.
3. Write me a short plan: which file becomes which screen/component, what you will install. Then go on without waiting.

## Step 1 — theme and fonts

Create `app/src/theme.ts` with these tokens and use them everywhere (no random hex in screens):

| Token | Hex |
|---|---|
| bg | #F2F0EB |
| card | #FFFFFF |
| ink | #161616 |
| line | #E2DED6 |
| muted | #6F6B63 |
| text2 | #4A4740 |
| blue / blueDark / blueLight / blueSoft | #2557F5 / #1A3FC2 / #B8CBFF / #EAF0FF |
| gate yellow | #FFD23F |
| red / redDark / redLight / redSoft / redText | #DC2626 / #A51B1B / #FECACA / #FEE2E2 / #B91C1C |
| green / greenDark / greenSoft | #16A34A / #15803D / #DCFCE7 |
| orange / orangeDark / orangeLight / orangeSoft | #D97706 / #B45309 / #FDE68A / #FEF3C7 |
| purple / purpleSoft | #6D28D9 / #EFEAFE |

Fonts: Inter (400–800) and JetBrains Mono (500–600) with `@expo-google-fonts/inter` and `@expo-google-fonts/jetbrains-mono`, loaded in the root layout. Mono font is used for all small UPPERCASE labels with letter spacing (like `MY FLIGHT · SAT 28 NOV`).

## Step 2 — shared components (`app/src/components/`)

- **LayeredButton** — the main button style. React Native has no multiple box-shadows, so build it as: two absolutely positioned rounded Views behind the button (layer 1 offset 4px down, layer 2 offset 8px down) and the button on top. On press (`Pressable`) the top moves down 4px with a quick animation, as if pressed in. Variants:
  - `blue`: bg blue, layers blueDark + blueLight
  - `ink`: bg ink, layers blue + blueLight
  - `red`: bg red, layers redDark + redLight
  - `orange`: bg orange, layers orangeDark + orangeLight
  - `white`: bg white with line border, one layer line
  - `soft`: bg blueSoft, blue text, one layer blueLight
  Main CTA size: width 290, height 56, radius 18, centered.
- **MonoLabel** — small uppercase mono text.
- **StatusBadge** — pill with a pulsing dot: ON TIME (green), DELAYED (orange), CANCELLED (red).
- **Ticket** — the boarding-pass card: white, radius 24, dashed divider with two half-circle notches. Used on Confirm and on all three Flight states.
- **Card** — white, radius 24, 1px line border, padding 16.
- **FadeInUp** — wrapper for the staggered enter animation (opacity 0→1, translateY 16→0, delay by index ~100ms). Use `react-native-reanimated` (already in Expo) or the `Animated` API.
- **ChatInput** — camera button + text input "Ask in any language…" + blue layered mic button.

## Step 3 — tab bar

4 tabs, in this order: **Flight · What's next? · Map · Assistant**. White bar, top border line. Active tab = rounded pill bg blueSoft with blue icon and bold blue label; others muted. No raised center button, no floating button. Map tab links to the existing map route.

## Step 4 — screens (one commit per screen)

Match each mockup:

1. **Onboarding** — `Main.dc.html`
2. **Is this your flight?** — `Confirm.dc.html` (bottom sheet over blurred background, ticket with gliding plane)
3. **Flight tab** — ONE screen with three states, chosen by flight status from the store:
   - `on_time` → `Flight.dc.html`
   - `delayed` → `FlightDelayed.dc.html`
   - `cancelled` → `FlightCancelled.dc.html`
   Build three view components and switch: `if cancelled → CancelledView, if delayed → DelayedView, else OnTimeView`.
   On the on-time view, the ✕ button in the top-right opens a centered confirm popup "Remove this flight?" with:
   - red layered "Remove flight & exit" → clears the flight from the store and goes back to onboarding
   - "Keep my flight" → closes
   - small mono link "FLIGHT CANCELLED OR DELAYED? ›" → opens the bottom sheet "What happened?" with "It's cancelled" / "It's delayed or moved" / "Everything is fine". Choosing one sets the flight status in the store (this is our demo switch).
4. **What's next?** — `Next.dc.html` (time-budget bar, mini-map, services tiles, near-you list)
5. **Assistant empty** — `Assistant.dc.html`
6. **Assistant chat** — `AssistantChat.dc.html` (avatars, numbered steps, source chip, confidence label, "Show route on map")
7. **Disruption** — `Disruption.dc.html` (full screen, scrollable, no tab bar): checklist with 3 tappable items and "X OF 3 DONE" counter (local state), rights card with €400 pop-in animation, care tiles, warning, sources, wheelchair card (only show if the user has the wheelchair need in the store), hotels, link to Assistant, CTA "Claim my €400" (ink, 290×56, centered).
8. **Complaint** — `Complaint.dc.html`: editable To/Subject/Letter, "Add receipts" (`expo-image-picker`), Copy (`expo-clipboard`, show a "✓ COPIED" toast for 2s), Open in Mail (`Linking.openURL('mailto:...')`). Fill flight number, date and amount from the store; keep `[PNR]` and `[Full name]` as placeholders the user edits.

Navigation must match the mockup links (`href` in the HTML = where the button goes).

## Step 5 — check

1. `npx tsc --noEmit` — zero errors.
2. Run the linter if the project has one.
3. `npx expo start` → press `w`, click through every screen and every state (use the demo switch). Fix anything that looks different from the mockups.
4. Commit.

## Final report (in Ukrainian, short)

- what screens/components you made (file list)
- what you installed
- data you mocked because the API does not have it yet (for the backend dev, e.g. `scheduled_arr`, `estimated_dep`, `estimated_arr`, delay minutes)
- anything you could not match and why
- remind me that nothing was pushed

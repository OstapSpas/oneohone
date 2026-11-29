# BUD Buddy — mobile app (Frontend 1)

## Stack
React Native + Expo (Expo Go), TypeScript, Expo Router (screens in `src/app/`), NativeWind (Tailwind classes via `className`), Zustand, AsyncStorage.

## Code style (important)
- No code comments.
- Simple, junior-readable code: clear names, small components, no clever one-liners.
- Function components only.
- All UI text goes through `useT()` from `src/i18n/useT.ts` (English default, Ukrainian, Hungarian, German). Add new keys to `src/i18n/en.ts` and the other dictionaries.
- Style only with NativeWind classes and colour tokens from `src/colors.js` via `tailwind.config.js` (`bg`, `card`, `ink`, `line`, `blue`, `red-soft`, etc.). No hardcoded hex values in components.

## Structure
- `src/app/` — screens and layouts only (Expo Router)
- `src/components/` — reusable UI (Button, Card, Badge, MonoLabel, Ticket, TabBar, DisruptionBanner, ChatInput)
- `src/types.ts` — types from the API contract in the root README.md (section 6)
- `src/api.ts` — one function per endpoint + `USE_MOCKS` switch
- `src/mocks/` — mock JSON per endpoint
- `src/store.ts` — Zustand store: ticket, flight, reportedStatus, locationNode, needs, lang, mode

## Design
- The only design source is `app/design-reference/*.dc.html` (HTML/CSS mockups, not code to copy). The old PNG mockups in `app/design/` are deleted.
- Follow the rules in `app/design-reference/PROMPT.md`:
  - Main buttons are layered: two rounded layers behind the button (4px and 8px down), the button moves 4px down when pressed. Use `src/components/Button.tsx`.
  - Tab bar has 4 tabs: Flight · What's next? · Map · Assistant. No raised center button, no floating chat button.
  - All UI text in English, exactly as in the mockups.
  - No code comments.
- Colour tokens live in `src/colors.js` (read by `tailwind.config.js`). Never hardcode hex values in components.
- Fonts: Inter for text, JetBrains Mono for small uppercase labels (`MonoLabel`).
- Store `mode` is `"home" | "airport" | "delayed" | "disruption"`.
- Demo switch: Flight tab ✕ → "FLIGHT CANCELLED OR DELAYED?" → bottom sheet "What happened?".

## Demo data
Flight W6 2269, Wizz Air, BUD → MAD (Schengen), 28 Nov 2026, dep 16:20, boarding 15:40, gate A12, terminal 2A, seat 12A. Never show the PNR (mask as `AB****`).

## Rules
- Work only on branch `feature/Ostap-front1`. Commit after each finished screen.
- Do not touch `backend/`, `frontend/`, or the map component folder (`src/components/AirportMap/` belongs to Frontend 2).
- The map tab shows a placeholder until Frontend 2 delivers `<AirportMap />`.
- After changes run `npx tsc --noEmit` and fix all errors.
# BUD Buddy — mobile app (Frontend 1)

## Stack
React Native + Expo (Expo Go), TypeScript, Expo Router (screens in `src/app/`), NativeWind (Tailwind classes via `className`), Zustand, AsyncStorage.

## Code style (important)
- No code comments.
- Simple, junior-readable code: clear names, small components, no clever one-liners.
- Function components only.
- All UI text in English.
- Style only with NativeWind classes and theme colors from `tailwind.config.js` (`bg`, `surface`, `primary`, `danger`, `success-soft`, etc.). No hardcoded hex values in components.

## Structure
- `src/app/` — screens and layouts only (Expo Router)
- `src/components/` — reusable UI (Button, Card, Badge, TabBar, ChatButton, DisruptionBanner)
- `src/types.ts` — types from the API contract in the root README.md (section 6)
- `src/api.ts` — one function per endpoint + `USE_MOCKS` switch
- `src/mocks/` — mock JSON per endpoint
- `src/store.ts` — Zustand store: ticket, flight, locationNode, needs, lang, mode

## Design
Mockups are now in app/design/: PNG images of every screen (and *.dc.html source files with exact sizes, if present).
Screens: onboarding, "is this your flight" popup, flight tab, what's next tab, chat, red disruption banner, disruption screen, complaint.
Ignore the map mockups (Map, MapDetailed, Map3D) — the map belongs to Frontend 2.
Use them for layout and spacing only: text in English, colors only from tailwind.config.js.
mode must be "home" | "airport" | "disruption". Commit app/CLAUDE.md too.
Now build the screens one by one, commit after each.

## Demo data
Flight W6 2269, Wizz Air, BUD → MAD (Schengen), 28 Nov 2026, dep 16:20, boarding 15:40, gate A12, terminal 2A, seat 12A. Never show the PNR (mask as `AB****`).

## Rules
- Work only on branch `feature/Ostap-front1`. Commit after each finished screen.
- Do not touch `backend/`, `frontend/`, or the map component folder (`src/components/AirportMap/` belongs to Frontend 2).
- The map tab shows a placeholder until Frontend 2 delivers `<AirportMap />`.
- After changes run `npx tsc --noEmit` and fix all errors.
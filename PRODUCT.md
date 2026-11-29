# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Air passengers at Budapest Ferenc Liszt International Airport (BUD) who are unfamiliar with the airport, time-pressured, and often reading in a second language. The brief singles out passengers in three situations: someone looking for a service and its opening hours, someone checking a flight's status and boarding time, and someone whose flight was delayed or cancelled — including a wheelchair user who needs PRM assistance and wants to know what they are entitled to. Special-needs onboarding also covers travelling with children, a pet, or oversized baggage.

## Product Purpose

BUD Buddy is a mobile web app (PWA) that answers a passenger's airport questions in the terminal: which services exist and when they are open, what is happening with their flight, what to do and what they may be entitled to when it is delayed or cancelled, and what the airport's rules are. Every AI answer carries sources, a confidence level, and concrete next actions. Success is the 3-minute live demo running end to end on a phone, with every AI answer showing sources and confidence and the cancelled-flight scenario producing correct EU261 amounts plus a ready complaint letter.

## Positioning

"The airport that answers back": one assistant that knows the passenger's flight (from a scanned boarding pass), their current position in the terminal, and their access needs, and answers from airport data plus EU passenger-rights law with sources and honest uncertainty. An airline app, the airport website, or a generic chatbot could not truthfully copy the combination of ticket-derived personal context, map routing, and deterministically computed rights with citations.

## Operating Context

- Hackathon 2026, challenge #6 "Ask the Airport — the airport that answers back", hosted around BUD. Four-person team: two frontend, one AI, one backend. Feature freeze roughly three hours before the end; deliverables are the repository, evidence of the passenger scenario, a live demo, and a pitch.
- The demo is a ~3-minute scripted scenario: scan a fake ticket, see the flight screen, ask "what next", route to a café through a lift, locate via a sign photo, ask about the pharmacy, switch the flight to cancelled, then show rights, PRM help, hotels, and a generated complaint, and finally answer "Can I trust this?".
- Passengers use it on a phone inside the terminal, often in a hurry. Camera and geolocation require HTTPS, so the app is tested on a phone over HTTPS early.
- Free-tier LLM and flight-data limits are low. Cached answers, a demo flight-state toggle (`/api/demo/flight`), and a mock mode are part of making the demo reliable.
- The working brief is written in Ukrainian; demo questions are in English; chat answers are expected in the user's language.

## Capabilities and Constraints

MVP scope (F1–F8), all required for the demo:

- F1 ticket scan: camera or PDF → IATA BCBP barcode → flight, date, seat, name, PNR; manual flight-number fallback.
- F2 flight screen: status, gate, boarding time, countdown to boarding, Schengen / non-Schengen (passport-control warning).
- F3 2D terminal map: plan of SkyCourt, Terminal 2A and 2B with food, cafés, toilets, pharmacy, gates, info desks, PRM assistance, ATMs; category filters.
- F4 route: line on the map from current point to a chosen place, with walking time.
- F5 "Where am I?": photo of a sign → vision model reads the text → map node → route; asks for another photo or manual choice when unsure.
- F6 AI chat: reachable from every screen, aware of flight, location, and needs; every answer returns text, sources, confidence, and actions (show route, open screen).
- F7 disruption mode: plain-language explanation, what to do now, EU261 rights with article references, PRM help, nearby hotels, generated complaint.
- F8 special needs: wheelchair, children, pet, oversized baggage at onboarding, affecting routes (lifts) and answers.

Optional, only after the MVP works (F9–F11): getting to the airport (bus 100E / Bolt), voice input, offline cache.

Explicit non-goals: 3D airport model, real-time indoor navigation (beacons, video tracking), intercity route planning.

Stack, fixed by the brief and the skeleton: React + Vite + TypeScript PWA with Tailwind and Leaflet (`CRS.Simple` over a terminal-plan image); FastAPI + Uvicorn on Python 3.11 with zxing-cpp, networkx, httpx; Gemini (Flash-Lite for chat, Flash for vision) behind a single `llm.py` interface with a fallback provider; RAG over bud.hu content, EU 261/2004, and EU 1107/2006; frontend on Vercel/Netlify, backend on Render/Railway or locally behind ngrok.

API contract is fixed in `backend/app/models/schemas.py` and README section 6: `Ticket`, `FlightStatus`, `Place`, `Route`, `ChatResponse`, `RightsResponse`, `ComplaintResponse`, and endpoints `/api/ticket/parse`, `/api/flight/{flight_iata}`, `/api/demo/flight`, `/api/places`, `/api/route`, `/api/hotels`, `/api/locate`, `/api/chat`, `/api/rights`, `/api/complaint`, plus `/api/transit` for F9.

Hard constraints: a real boarding pass must never appear in the repo or on slides (it carries a name and PNR); API keys live only in `.env`; the AI answers only from tool and RAG data and says so when data is missing.

Open or undecided (inferred from the brief, not confirmed in an interview):

- Launch languages. The brief requires answering in the user's language but names no supported set; English and Ukrainian are the only ones evidenced.
- Final product name. "BUD Buddy" is explicitly a working title that may change.
- The terminal-plan base image and the exact hotel search radius.
- F9–F11 remain optional and undecided until the MVP is complete.

## Brand Commitments

- Working name "BUD Buddy", explicitly replaceable if a better name is found.
- The judge-facing trust stance is binding: every AI answer exposes its sources and confidence, and rights are phrased as "you may be entitled", never "you will get".
- PNR is never shown in the demo.
- No logo, palette, typeface, or voice decisions exist yet.

## Evidence on Hand

- The full hackathon brief lives in git history at commit `78855f2^`: `task/README.md` (problem, features, user flow, architecture, API contract, data sources, demo script, deliverables) and `task/ai.md` (AI module responsibilities, RAG sources, prompt rules, test questions, definition of done).
- Backend skeleton: complete Pydantic contract in `backend/app/models/schemas.py`, AI router wired in `backend/app/routers/ai.py`, app entry in `backend/app/main.py`, dependency list and `.env.example`.
- Frontend and `docs/` contain only `.gitkeep` placeholders: no UI exists yet.
- No real testimonials, customers, benchmarks, screenshots, or visual assets exist. Future work must not fabricate them; airport facts (services, hours, gates) must come from bud.hu, OSM, or the brief, never from invention.

## Product Principles

1. AI is the heart; the ticket, map, and flight status exist to make its answers personal and actionable.
2. Never assert what cannot be sourced: every claim carries a source and a confidence level, and missing data becomes an honest "I don't know" plus a route to an info desk.
3. Deterministic rights, honest phrasing: EU261/1107 amounts are computed in code, not by the LLM, and stated as possibilities.
4. Context over questions: use the scanned flight, current position, and stated needs before asking the passenger anything.
5. Demo-first reliability: the 3-minute scenario must work on a phone over HTTPS; caching and mock mode are legitimate product features.

## Accessibility & Inclusion

Passengers with reduced mobility are a first-class audience, not an afterthought: wheelchair users get accessible routes (lifts, not escalators), PRM assistance points on the map, and EU 1107/2006 rights. Onboarding captures wheelchair, children, pet, and oversized-baggage needs. No specific conformance target was stated in the brief; WCAG 2.2 AA is assumed as the baseline and should be confirmed.

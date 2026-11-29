# Air Buddy

**The airport that answers back.**

## Inspiration

Airports are built for people who know how they work. Everyone else — a first-time flyer, a family with a stroller, a wheelchair user, someone whose flight was just cancelled — has to assemble the answer from a departure board, paper map, three apps and an information desk.

The information usually exists already; it just is not where the passenger is standing, in the language they read, when they need it. So we built an assistant that starts from the passenger's actual ticket and position and answers from verified data rather than model memory. The target was Budapest Ferenc Liszt International Airport (BUD), whose terminal and signage confuse anyone who does not fly weekly.

## What it does

**Your flight, read from your ticket.** Scan the boarding-pass barcode, import the PDF, or type the flight number. It parses the BCBP data and shows gate, terminal, boarding countdown, delay, and whether the route leaves the Schengen area, where passport control applies.

**Indoor navigation that knows the terminal.** A multi-floor map generated from OpenStreetMap places gates, security, shops, toilets, lounges and assistance desks. Dijkstra routing over a real graph gives walking directions with floor changes; a step-free mode prefers lifts for wheelchair users and large luggage.

**"Where am I?" without relying on GPS.** GPS is unreliable indoors, so the passenger photographs the nearest sign. A vision model reads the text, and deterministic code matches it against gate and venue names to return a position — or candidates when a chain shop appears twice. No match means manual placement by long-pressing the map — an explicit fallback. A returned match can still be wrong, and the passenger can replace it by hand.

**An assistant that cites its sources.** Chat covers the flight, terminal, baggage and check-in rules, travel documents and passenger rights. A tool-calling agent: answers are grounded in tool results — flight data, places, routes, airport documents — and carry source IDs. A citation the model was not given is dropped and confidence is lowered; with no sources, the app points to the information desk.

**Disruptions and passenger rights.** Delayed, cancelled and missed flights get a dedicated screen: what happened, what to do next, and that the passenger may be entitled to compensation. EU261/2004 amounts are estimated in code from distance and delay, with the applicable articles cited; the model does not produce the figure. It also covers care, assistance desks and hotels, and can draft a complaint letter.

**Around the airport.** The app covers getting to the airport (100E bus or taxi) and exiting after landing. Interface languages: English, Ukrainian, Hungarian, German.

## How we built it

**Backend — Python, FastAPI.** One service exposes ticket, flight, map, routing, location, chat, rights, complaint, hotels, transit and push endpoints. Boarding passes are decoded with zxing-cpp (images) and PyMuPDF (PDFs); raw BCBP strings are parsed directly. Flight status sits behind a provider abstraction with mock, cached and live modes, and live data from AeroDataBox or AviationStack.

**Maps — OpenStreetMap to a routable graph.** An offline build step converts OSM data into a per-airport package: floor plans, places, a node graph, and edges tagged with floor, stairs and lifts. At runtime only static cached data is served. BUD has a full multi-floor package; a second proves the format is airport-agnostic.

**Location — vision plus deterministic matching.** Vision only extracts text; matching it to gates and venues is plain, testable code, and ambiguity goes back to the passenger.

**AI — a constrained tool-calling agent.** The agent runs on an OpenAI-compatible gateway: `glm-5.3-flash` for chat and vision, `deepseek-v4.1-flash` as a text fallback, `bge-m3` embeddings. Retrieval is hybrid — BM25 plus embeddings with reciprocal rank fusion — and embeddings are precomputed locally. Tools cover flights, places, routing, knowledge, rights, hotels and complaints; the PNR never reaches the model. Complaint drafts use `{{PASSENGER_NAME}}`, `{{PNR}}` and `{{AMOUNT}}` placeholders, and the backend rejects any polish that loses a placeholder or a number.

**Frontend — Expo and React Native.** Expo Router, a typed API layer, and Zustand for ticket, needs and navigation state; React Native Web runs the same code in a browser. The MapLibre bridge turns graph IDs into map features, so routing, floor switching and the position marker match the assistant's data.

**Testing.** Roughly 280 pytest tests cover the API contract, routing, flight providers, ticket parsing, source and confidence rules, rights and complaint safety. Some integration tests need live provider keys or demo artifacts, so we do not treat the suite as unconditionally green. Chat and vision evaluation scripts let us compare prompt changes.

## Challenges we ran into

**Making the AI defensible at an airport.** A fluent answer that is wrong about a gate is worse than no answer. Getting the model to call tools consistently, cite only the IDs it was given, and admit ignorance took more work than the feature itself. The fix was structural: server-assigned sources, dropped unknown citations, capped confidence for stale data, legal amounts in code.

**Indoor positioning.** GPS is unreliable indoors, beacons would need hardware we did not have, and typing a gate number partly defeats the purpose. Reading the sign in front of them fit: the passenger already has a camera, and signs are what airports use to answer this question.

**Map data quality.** OSM terminal data is uneven, with inconsistent floor tagging. Sensible routes meant cleaning it offline and encoding floor transitions explicitly as stairs and lifts.

## Accomplishments that we're proud of

- From a real boarding pass to a walking route to the right gate on the right floor.
- A verifiable trust model: invented citations dropped, no model-authored compensation figures, an explicit "I don't know" path.
- Passenger rights computed deterministically, with the relevant EU261/2004 articles next to the estimate.
- Indoor positioning that needs only the camera, with step-free routing as a first-class mode.

## What we learned

The hard part of an AI product is constraint, not generation. Flight status, opening hours and compensation thresholds are lookups, not reasoning problems. Accessibility work improved the product for everyone, and fixed test flights plus precomputed embeddings made it demonstrable.

## What's next

- **More airports.** The pipeline is airport-agnostic; BUD is complete and a second package validates it, so expansion is a data problem, not a rewrite.
- **Live operational data,** including gate changes and security wait times, inside the same source-and-confidence model.
- **Push in production.** The backend can register Expo tokens and send status messages, but the app does not yet request permission and tokens are held in memory.
- **Deeper accessibility** — quieter routes, realistic walking speeds, clearer floor changes — and more languages.

## Built with

`Python` · `FastAPI` · `Pydantic` · `pytest` · `OpenStreetMap` · `MapLibre GL` · `Expo` · `React Native` · `Expo Router` · `TypeScript` · `Zustand` · `NativeWind` · `zxing-cpp` · `PyMuPDF` · OpenAI-compatible LLM gateway (`glm-5.3-flash`, `deepseek-v4.1-flash`, `bge-m3`) · BM25 + reciprocal rank fusion · Dijkstra routing · Expo Push Notifications · `Docker`

---

*Air Buddy is a hackathon project for the BUD passenger experience, not affiliated with or endorsed by Budapest Airport. Demo mode uses clearly labelled invented test flights; live flight data requires provider API keys. Compensation information is guidance based on EU261/2004, not legal advice.*

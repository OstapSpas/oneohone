# Air Buddy — Frontend 2 Visual Direction

Design language for the airport map, indoor navigation, route visualization,
place selection, and camera-based localization surfaces. Established in Figma
([Terminal Map · Frontend 2](https://www.figma.com/design/Ll3dEYHuFLq8eEyzuD0RFR),
page `Terminal Map · Frontend 2`) and binding for implementation.

The direction is a **hybrid architectural 2.5D map** traced from the real
Budapest Airport Terminal 2 plan: white walkable surfaces, light-gray extruded
walls, graphite typography, generous paper ground, and a single blue reserved
for navigation. It should feel spacious, premium, and architectural — not like
Google Maps, not like a generic floor plan.

---

## 1. Core principles

1. **Trace, never invent.** Building footprints, piers, and corridors follow the
   real terminal geometry (references in `.impeccable/reference/`). No rooms,
   corridors, or gates that the plan doesn't support.
2. **One accent.** Graphite ink carries all structure; blue (`#1E56E8`) is used
   *only* for: your position, the active route, the selected/destination place,
   PRM assistance, and primary action buttons.
3. **Architectural, not cartographic.** Small-caps mono annotations, hairline
   strokes, subtle extrusion. No saturated fills, no drop-pin clutter.
4. **Trust is visible.** Data provenance and confidence are stated in mono
   microcopy (`SOURCE BUD.HU`, `±1.2 M`, `ESTIMATED … VERIFY WITH SIGNAGE`).
5. **Same chrome everywhere.** Every screen shares the translucent header,
   floating collapsible floor selector (map screens), and card system below.

## 2. Color tokens

Figma variable collection **Map Tokens** — use these, not raw hex.

| Token | Hex | Usage |
|---|---|---|
| `ground/paper` | `#F1F0ED` | Map ground, screen background |
| `surface/roof` | `#FFFFFF` | Walkable building tops, cards, sheets |
| `surface/wall-south` | `#D2D0CA` | Extruded walls facing viewer (SW faces) |
| `surface/wall-east` | `#DAD8D2` | Extruded walls in side light (SE faces) |
| `line/hairline` | `#C7C5BF` | Building outlines, markers, chip borders |
| `line/road` | `#DAD8D2` | Roads / apron context lines |
| `ink/primary` | `#23272B` | Titles, values, primary glyphs |
| `ink/secondary` | `#6E7276` | Subtitles, metadata |
| `ink/tertiary` | `#9A9DA1` | Zone labels, mono microcopy, placeholders |
| `accent/nav` | `#1E56E8` | Route, you, selection, PRM, primary buttons |
| `accent/nav-soft` | `#E7EDFC` | Blue tag/pill backgrounds |
| Divider | `#ECEAE6` | Hairlines inside cards/sheets |
| Camera viewport | `#191C1F` | Viewfinder background only |
| Corridor hints | `#31373C` / `#2B3136` | Abstract viewfinder lines only |

## 3. Typography

- **Archivo** — all UI text. Weights: Regular (body 11–12.5), Medium
  (labels, buttons 11–13), Semi Bold (titles 13–18), Bold (key figures 16).
- **Fragment Mono** — all map annotations and microcopy: zone labels
  (`SKYCOURT`), gate numbers, eyebrows (`DEPARTURES · LEVEL 1`), tags
  (`STEP-FREE`), data-provenance lines. Sizes 6.5–9 with +0.5–1.5 tracking,
  mostly uppercase.
- Zone/gate labels are always mono, always `ink/tertiary` or `ink/secondary`.
- Never use mono for buttons or body copy.

## 4. Map rendering rules

- **Projection:** plan + vertical extrusion, screen scale 0.55 from the traced
  plan space; extrusion height H = 14 px at 390×844, identical for every volume.
- **Volume shapes** (traced from `.impeccable/reference/`):
  - Piers are long narrow bars (plan half-width ≈ 17–18) running NW→SE.
  - Pier A carries one widened hall section ("1. móló") built with **stepped,
    chamfered transitions** — never long tapers — and the hall bulges
    asymmetrically toward the landside/corridor side (SW half-width ≈ 46 vs
    NE ≈ 34).
  - Jet bridges are **T-shaped** (thin stem + wider foot) perpendicular to the
    pier, starting inside the roof line so they read as attached.
  - SkyCourt is an irregular heptagon (never a regular octagon); 2A and 2B are
    irregular 6–7 vertex masses; the 2A corridor tucks under both roofs.
- **Paint order (unified complex, not separate polygons):** ground context →
  **one unified shadow silhouette** (all roof polygons offset +7 px screen-y,
  flat `#E6E4DF`, painted first so overlaps merge into a single shadow, then
  softened with a 3 px layer blur so the complex sits like a model) →
  all wall quads → all roofs in attachment order (jetties → corridor → Pier B →
  2B → SkyCourt → Pier A → 2A) so adjoining volumes cover each other's seams.
- **Walls:** for each footprint edge sloping downward (uy > 0.25), extrude down
  `H`; fill `wall-east` when the edge normal points east (ux > 0.35), else
  `wall-south`. Roofs are white with a 0.8 px `line/hairline` stroke and round
  line joins.
- **Ground:** `ground/paper` everywhere; roads as 1.5 px `line/road` curves;
  context (e.g. other terminals) as 1 px dashed `#D8D6D1`.
- **Verified detail layer:** pier spine walkway centerlines (0.7 px
  `line/hairline`) and the SkyCourt hall inset outline (footprint scaled 0.85
  toward centroid, 0.8 px hairline). Extend this layer only with geometry
  traceable to the reference plans.
- **Annotations:**
  - Gates are mono 7 px labels centered exactly on the pier centerline at their
    **station**; each gate's jet bridge extends outward from that same station
    (alternating NE/SW sides), so labels and bridges are always paired.
  - Only gates on the narrow pier sections are labeled on the pier — the
    widened hall stays clean (reference style) and carries the pier zone name.
  - Gates that sit on a terminal mass in the reference (e.g. `B9` on 2B) are
    labeled there, not on the pier.
  - The pier zone name sits *inside* the widened hall (reference "1. móló"
    convention); other zone labels (`SECURITY`, `PASSPORT CONTROL`) sit on
    paper or clear roof areas, never on walls or seams.
  - Terminal names are mono 8 px inside the building mass; north arrow top-right.
- **Markers:** white circles with hairline stroke and a small ink core
  (r ≈ 6–9). Your position and selected/destination places use a blue core,
  blue 1.5 px stroke, and a soft blue halo ring (3× radius at 14% opacity).
  Non-route markers dim to 30–40% opacity when a route or selection is active.
  Luggage storage (`luggage_storage`) uses the same white/hairline marker with
  a small suitcase glyph and a quiet `Luggage` label.
- **Route cord:** white 7 px casing + `accent/nav` 3.5 px core, round caps and
  joins, following walkable centerlines (pier spines / corridor). Cords are
  anchored to station coordinates on the traced centerlines: route start and
  destination markers sit on the same coordinates the geometry defines
  (You at SkyCourt center `(286,346)`; Gate A12 at pier A station t=0.10
  `(61,146)`; Costa Coffee inside SkyCourt's south edge `(292,388)`).
- **Walkable-corridor rule (geometry contract):** every cord segment must lie
  inside the traced footprints (Pier A ∪ SkyCourt ∪ connector corridors);
  verified per-segment against the plan polygons, with ≥ 3.5 px clearance so
  the 7 px casing never spills onto apron. The SkyCourt ↔ Pier A connection is
  the narrow wedge where the pier's southeast end overlaps SkyCourt's top-left
  edge (`(291–315, 266–281)`), so the Gate A12 route doglegs:
  `(286,346)` → doorway `(300,274)` → pier junction `(264,240)` →
  Pier A centerline → `(61,146)`. Pier A's centerline runs at slope ≈ 0.49
  (guide `(33,132)→(313.5,270.6)`) with two small edge jogs at `x≈184` and
  `x≈258`; the straight shot from You to the gate is **not** walkable and must
  never be used. Intra-SkyCourt cords (lift/escalator/Costa/Pharmacy) stay
  inside the SkyCourt polygon. Route pucks and markers share the same 2.5D
  projection as the plan (plan-frame coordinates).
- **Level changes:** small rounded-square markers at transition nodes, white
  glyph on blue fill (or gray when not step-free), plus a Medium 8 blue caption
  (`Lift · to L0`, `Escalator · to L2`):
  - Lift — blue square, white **L**; `accessible: true`.
  - Escalator — blue square, white steps glyph; not step-free.
  - Stairs — gray square (`#9A9DA1` fill), white steps glyph; only shown when
    avoid-stairs is OFF; never on accessible routes.
  - Level changes are surfaced as route steps too.
- **Multi-floor routes:** the current level's cord is solid (white 7 px casing +
  blue 3.5 px core); cord segments on **other levels render dashed** —
  `stroke-dasharray 2 8`, round caps, white casing + blue core at 60% opacity —
  so the off-level path stays present but visually secondary. The transition
  node carries a level-change marker with a caption naming the target level
  (`Escalator · to L2`, `Lift · to L0`), and destination markers on other
  levels carry a level suffix in their label (`Costa Coffee · L2`,
  `Pharmacy · L0`).
- **Level semantics** (matches backend `floor` field): L0 ground/arrivals,
  L1 departures, L2 mezzanine (SkyCourt). The verified 2.5D geometry is the
  **L1 departures plan**; L0 reuses the same traced footprints with schematic
  zone labels (`CHECK-IN`, `BAGGAGE CLAIM`, `ARRIVALS`) and an explicit mono
  caption `GROUND LEVEL · SCHEMATIC ZONES` — L0 interior detail is demo data,
  not traced fact. When you are on another floor, your marker renders as a
  ghost (white 70% fill, gray core, 55% opacity) tagged `YOU · L1`.
- **Active navigation:** the walked portion of the cord turns gray
  (`ink/tertiary` 3.5 px core on white casing); the remaining portion stays
  blue. A live position puck (20 px, blue ring, halo, drop shadow) rides the
  walked/remaining boundary. A dark instruction banner (ink `#23272B`, radius
  14, arrow glyph, `Continue straight` Semi Bold 14 + 11 px distance line, and
  a translucent `LIVE` camera-tracking chip) floats top-left; the bottom
  progress card shows destination, ETA, a 6 px blue progress bar, next-step
  row, and `End` (ghost) + `Recalibrate` (blue outline) actions.
  - **Recalculating** (`60:722`) — the instruction banner swaps to
    `Recalculating…` + `Finding your position — one moment`; the last known
    cord, puck, and progress card stay exactly in place (no fabricated
    movement while the position is unknown).
  - **Arrived** (`60:931`) — the whole cord is walked-gray, the puck rests on
    the destination station, the banner badge reads `ARRIVED`, the bar is full
    (`100%`), and the card reads `You have arrived` + arrival line; the
    next-step row is removed.
- **Chat-driven map results:** when an AI answer puts places or a route on the
  map (`show_places` / `show_route`), results keep full-strength markers and
  the standard cord while non-result markers and labels dim to 30%; the card
  carries the result with the mono provenance line
  (`FROM YOUR CHAT · SOURCE BUD.HU`). No new marker styles are introduced.
- **Empty filter state:** with a filter that matches nothing on the current
  floor, place markers are removed (your position stays), the matching chip
  activates, and the card becomes a quiet empty state: title, one-line
  explanation pointing at the fix (switch floors or clear the filter), mono
  `FILTER … · NO RESULTS ON LEVEL n`.
- **Manual localization, always available:** a long-press anywhere on a map
  sets/updates your position directly (snapping to the nearest graph node) —
  no camera round-trip required. Browse screens carry a quiet mono hint above
  the chips: `LONG-PRESS MAP TO SET YOUR POSITION`. Manual select is reachable
  from every camera uncertainty/error state *and* from the map itself, so
  localization never dead-ends.

## 5. Components

- **Header** — full-width, white 85% + background blur (r 20), 88 px tall:
  32 px circular back/close button and title (Archivo Semi Bold 13, uppercase
  location) over mono eyebrow (`DEPARTURES · LEVEL 1` / `CAMERA LOCALIZATION`).
  The header carries **no floor switch** — level selection lives in the
  floating Floor selector component. No simulated OS status bar or home
  indicator.
- **Floor selector** (shared component set, Figma `51:27`) — floating control,
  lower-right, anchored right edge x = 374 with its bottom 12 px above the
  chips row / next bottom chrome; stays above cards and sheets in z-order.
  Two variants (`State`):
  - **Collapsed** (default) — 56×36 white pill, radius 10, hairline stroke,
    card shadow; horizontal row: graphite layers icon (14 px), current floor
    label (mono 10, `L1`), subtle chevron (`#9A9DA1`); invisible 44×44 px
    touch target centered on the pill. Tap expands.
  - **Expanded** — 44×130 white panel, radius 12, same stroke/shadow; three
    38×40 rows (`L2/L1/L0`, mono 10) with 2 px gaps; active level is a
    graphite pill with white text, inactive levels quiet graphite labels.
    Selecting a floor or tapping outside collapses back, and the collapsed
    label shows the newly selected floor.
- **Camera entry** (shared component, Figma `60:70`) — the "Where am I?"
  floating control: 44×44 white, radius 12, hairline stroke, card shadow;
  viewfinder corner-bracket glyph (18 px, graphite) with a blue center dot
  (position semantics). Anchored right edge x = 374, stacked 8 px above the
  Floor selector on every map-browsing screen; full invisible touch target.
  Opens the camera localization flow.
- **Filter chips** — horizontal row at 20 px left margin; white pills,
  hairline stroke, Archivo Medium 11, radius 999, 12/7 padding, 8 px gap.
  Active chip is graphite with white text. Row may bleed off-screen (scroll).
- **Cards** (place card, route card, position card) — white, radius 16,
  1 px hairline stroke, shadow `0 10 30 rgba(20,21,23,0.10)`, 16 px padding,
  358 px wide, 16 px side margins.
  - Head row: title (Semi Bold 15) + blue-soft tag (`STEP-FREE`, `VIA LIFT`,
    mono 8, radius 6) or primary button. A live **open/closed tag**
    (`OPEN NOW` / `CLOSED`, same pill style) leads the tag row whenever the
    place's status is known — hours text alone is never the only signal.
  - Route meta: Bold 16 blue minutes + Medium 11.5 graphite distance/notes.
  - **Steps list:** 7 px dots — blue dot for level change, hollow for walking,
    ink dot for arrival — with Regular 11 labels.
  - **Action rows** sit 12 px below the last content row and keep a 16 px
    bottom inset (matching the horizontal padding); card height adapts to its
    content — buttons are never squeezed against the card edge.
  - **Avoid stairs toggle:** 36×20 blue switch, 16 px white knob (accessible
    routes default ON).
- **Place sheet** (place selection) — white sheet, radius 20 top corners,
  upward shadow, grabber 36×4 `line/hairline`; name 18, mono subtitle,
  status pills (`OPEN · UNTIL 21:00` / `CLOSED` + `STEP-FREE · LIFT`),
  hairline dividers `#ECEAE6`, detail rows (mono 8.5 label left,
  Regular 12.5 value right), distance line, action row: blue `Route` button
  (fill) + outline `Save`.
- **Buttons** — primary: blue fill, white Medium 13, radius 10, 12 px vertical
  padding; secondary: white fill, hairline stroke, ink text. Full-width in
  cards, FILL+fixed in split action rows.
- **Camera localization** — one shared camera interface rendered in seven
  states; only the overlay, status messages, and actions differ. Every state
  uses the **same viewport stack** (bottom → top): blurred corridor perspective
  lines → out-of-focus context sign panels → vignette → ambient light falloff
  (soft top light, darkened bottom) → state overlay (reticle / sign) → mono
  captions. Background layers never overlap the recognized sign or recognition
  overlay; the in-view sign always sits above the reticle. Header keeps the
  standard close/back button and mono eyebrow. The states:
  - **Scanning** (`9:4`) — blue corner-bracket viewfinder sized to frame the
    sign in view; instructive caption `POINT AT A GATE SIGN OR DIRECTORY` plus
    a privacy reassurance line in Archivo (never mono).
  - **Processing** (`60:126`) — the reticle holds on the sign while the vision
    model works: caption `READING SIGN · ONE MOMENT`; card `Reading the sign`
    + `Comparing against the terminal plan`, mono
    `USUALLY A FEW SECONDS · NO POSITION ASSUMED`; actions `Enter manually`
    (escape hatch) + `Retry`. No decorative spinner beyond the blue head dot.
  - **Wayfinding sign** (shared by scanning) — authentic airport
    signage, not a UI card: 204×62 panel, graphite `#1F2429`, radius 3, soft
    contact shadow; left-aligned `SKYCOURT` (Semi Bold 13.5, +2 tracking) over
    a 1 px divider and `GATES A10–A25` (mono 8.5); chunky white directional
    arrow at the right edge, vertically centered. Identical in both states;
    sharp against the blurred background.
  - **Localized — high confidence** (`75:152`) — no extra confirmation step
    (per the Frontend 2 assignment): the map replaces the viewfinder, the You
    marker is placed **directly** on the recognized station (Gate A12), the
    header eyebrow reads `POSITION FOUND`, and a dark read-back toast — check
    icon, `You're near Gate A12` + `Read from the sign: "A12"`, camera
    chip `JUST NOW` — rests on the bottom card line (y = 765, bottom edge
    829). The toast honestly reads back what the sign said; no percentages,
    ± meters, or confidence scores.
  - **Possible match — medium confidence** (`60:177`) — the recognition frame
    and caption turn muted graphite: `POSSIBLE MATCH · GATES A10–A25`; the
    card asks `Is this your sign?` with the read-back line
    (`Read: GATES A10–A25 · toward Pier A`); actions `Yes — show me on the
    map` + `Not here? Try again` / `Select manually`. Honest
    uncertainty — never a fabricated match percentage.
  - **Not found** (`23:7`) — same reticle in muted gray, dot only; warm Archivo
    copy (`No landmark recognized yet` + guidance); card states the failure
    plainly and offers `Select on map` (primary) + `Try again`.
  - **Permission denied** (`60:686`) — reticle in muted gray, dot only;
    caption `CAMERA UNAVAILABLE`; card `Camera is turned off` + browser
    permission guidance; actions `Select on map` (primary, straight into
    manual select) + `Open settings`. Camera-blocked is never a dead end.
  - **Manual select** (`23:8`) — map replaces the viewfinder: prompt pill
    `Tap your location on the map`, dashed blue placement pin with crosshair
    ticks and a soft halo, card `Pin placed` with mono provenance
    (`YOU SET THIS POSITION · LONG-PRESS TO MOVE`), `Set position here` +
    `Camera`. Manual select is the universal fallback — reachable from every
    uncertain/error camera state and directly from any map via long-press.
  - No simulated accuracy figures (`±X.X M`, match percentages) anywhere;
    uncertainty is expressed qualitatively and provenance is always stated.

## 6. Screen inventory (Figma node IDs)

The canvas is organized into labeled Figma sections in user-flow order:
`01 · Map — browse, filter & places` (`63:152`), `02 · Route planning &
accessibility` (`63:153`), `03 · Active navigation` (`63:154`),
`04 · Camera localization` (`63:155`), `05 · Shared components` (`63:156`).
Alternative states sit in the same row as their primary screen.

| Frame | Node | Contents |
|---|---|---|
| Map — Rest | `3:14` | Refined plan (`15:2`) + luggage-storage marker, header, chips (All active), long-press hint, place card with `OPEN NOW` tag |
| Map — Route | `3:15` | Refined plan + cord (`19:2`), lift marker on cord, route card, chips (Café) |
| Map — Place selection | `9:2` | Refined plan (`19:167`), selection emphasis, expanded place sheet |
| Map — Accessible route | `9:3` | Step-free cord through SkyCourt doorway + Pier A centerline (`56:56`/`56:58`), PRM chips, toggle card |
| Camera — Localize | `9:4` | Realistic viewfinder (vignette, sign in view), reticle, position card |
| Map — Floor select (L0) | `23:2` | L0 plan, schematic zones (`23:176`), ghost `YOU · L1`, expanded floor-selector popover |
| Route — Multi-floor | `23:3` | Plan + cord (`23:355`): solid L1 to escalator, dashed L2 to Costa; escalator marker; floating Floor selector; card `VIA ESCALATOR` |
| Route — Accessible multi-floor | `23:4` | Plan + cord (`23:596`): solid L1 to lift, dashed L0 to Pharmacy; wheelchair `Avoid stairs · on` pill; floating Floor selector; card `VIA LIFT` |
| Navigation — Active | `23:5` | Plan + walked/remaining cord along Pier A centerline (`56:60`/`56:63`), live puck at 45% (`25:171`), instruction banner, progress card, End/Recalibrate |
| Camera — Localized | `75:152` | High-confidence result: You marker placed directly on Gate A12, bottom read-back toast `JUST NOW` — no confirm step |
| Camera — Not found | `23:7` | Dashed reticle, honest-uncertainty card, Select on map / Try again |
| Camera — Manual select | `23:8` | Plan + dashed placement pin (`25:265`), prompt pill, pin card |
| Camera — Processing | `60:126` | Held reticle on sign, `READING SIGN · ONE MOMENT`, reading card, Enter manually / Retry |
| Camera — Possible match | `60:177` | Muted recognition frame, `POSSIBLE MATCH` caption, `Is this your sign?` card (medium confidence) |
| Camera — Permission denied | `60:686` | Gray reticle, `CAMERA UNAVAILABLE`, Select on map / Open settings |
| Map — Chat results | `60:215` | Chat-placed Pharmacy highlight + cord, non-results dimmed 30%, card `FROM YOUR CHAT` |
| Map — Empty filter | `60:1153` | Toilets chip active, place markers cleared, empty card `No toilets on this floor` |
| Navigation — Recalculating | `60:722` | Banner `Recalculating…`, cord/puck/progress held in last known state |
| Navigation — Arrived | `60:931` | Full gray cord, puck at gate station, `ARRIVED` badge, 100% bar, arrival card |

All map frames share the identical approved geometry (v6): same volumes,
same unified blurred shadow, same label stations. Plan node per frame is named
`Plan`, `Plan · Route`, `Plan · Accessible route`, `Plan · L0`,
`Plan · Route multi-floor`, `Plan · Accessible multi-floor`,
`Plan · Active nav`, `Plan · Manual select`, or `Plan · Localized`
(SVG-derived vectors). Every
map-browsing frame also carries a `Camera entry` instance (`60:70`) stacked
8 px above its Floor selector.

## 7. Do / Don't

- Do keep ≥ 40% of the viewport as calm paper around the plan.
- Do dim everything that isn't the current task (route, selection).
- Do state uncertainty in mono microcopy rather than hiding it.
- Don't introduce a second accent color or filled-area map styling.
- Don't add OS chrome simulations (status bar, home indicator).
- Don't invent geometry — extend only from the traced references.
- Don't put mono on buttons or long body text.

## 8. Demo scenario data (canonical)

Places: Costa Coffee (café, 05:00–21:00, SkyCourt mezzanine), Pharmacy,
PRM assistance desk, Info, ATM, WC; Gate A12. Routes: you → Costa Coffee
(4 min · 320 m, via lift, step-free), you → Costa Coffee L2 (5 min · 180 m,
via escalator), you → Pharmacy L0 (7 min · 260 m, via lift, step-free,
escalator avoided), and you → Gate A12 (8 min · 410 m, step-free,
avoid-stairs ON; active-navigation demo at 45% walked). Source of truth for
copy: backend `backend/app/models/schemas.py` (Place/Route shapes; `floor`:
0 = arrivals, 1 = departures, 2 = mezzanine).

**Verified vs demo geometry.** Traced as fact: terminal/pier footprints, jet
bridges, SkyCourt, 2A/2B masses, corridor, gate stations. Illustrative demo
data (marked on-frame with mono captions where shown): L0 interior zones,
escalator/lift positions, place coordinates, route step counts.

## 9. Open items

- Final product name ("BUD Buddy" working title) — rename strings when agreed.
- Terminal-plan base image licensing for the shipped map tile.
- WCAG 2.2 AA verification pass before release.
- Languages EN/UK (evidence-backed only).

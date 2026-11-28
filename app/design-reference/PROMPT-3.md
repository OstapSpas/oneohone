# Task 3: new "What's next?" screen

Same project and same rules as `app/CLAUDE.md`, `PROMPT.md` and `PROMPT-2.md`:
- branch `feature/Ostap-front1`;
- change only files in `app/`;
- no code comments, simple junior-readable code;
- all UI text in English;
- commit after each step, do not push;
- do not run `npx expo start`, only `npx tsc --noEmit`;
- do not touch the map code and do not add geolocation.

The new mockup is `app/design-reference/Next.dc.html` (v3). It replaces the old "What's next?" design. Rebuild the What's next tab (`src/app/(tabs)/next.tsx`) to match it exactly. The screen scrolls vertically as one `ScrollView`, and the tab bar stays fixed.

## Step 0 — read

Read the mockup, the current `next.tsx`, its components, the place/POI data, the mocks and `src/flightState.ts`. Write a short plan, then go on.

## Step 1 — data

Re-use the existing places data (API + mocks). If something is missing, extend the type with optional fields and the mocks:

```ts
type PlaceCategory =
  | "food" | "coffee" | "shop" | "pharmacy" | "wc"
  | "assist" | "lounge" | "kids" | "charge" | "bakery";

interface Place {
  id: string;
  name: string;
  category: PlaceCategory;
  walkMinutes: number;
  openUntil?: string;
  stepFree?: boolean;
  onRouteToGate?: boolean;
  note?: string;
  priceLevel?: 1 | 2 | 3;
}
```

Mock at least the places from the mockup: [Café], [Restaurant], [Pharmacy], [Duty free], [Bakery], Charging point, [Quiet lounge], [Restaurant 2]. Keep the `[...]` placeholder names, because the real names come from the backend later.

## Step 2 — "fits my time" logic

Create `src/placeFit.ts` with one pure function:

```ts
getPlaceFit(place, freeMinutes) // returns { fit: "fits" | "tight" | "no", totalMinutes }
```

- `totalMinutes = walkMinutes * 2 + VISIT_MINUTES[category]`
- Put `VISIT_MINUTES` in one constant: food 35, coffee 15, shop 15, pharmacy 10, wc 5, assist 10, lounge 40, kids 20, charge 5, bakery 8.
- `freeMinutes` is the blue "EAT & RELAX" part of the time bar, so it uses the same numbers as the bar.
- Rules:
  - `totalMinutes <= freeMinutes` → `"fits"`
  - `totalMinutes <= freeMinutes + 10` → `"tight"`
  - otherwise → `"no"`

## Step 3 — screen layout (top to bottom)

1. **Location pill** "SKYCOURT · LEVEL 1 ▾" and **EN**. Keep them as they are now.
2. **Title** "You have 1h 20m" (real countdown, 30px), the line "Boarding 15:40 · Gate A12" and the **time bar** (EAT & RELAX / WALK / BUFFER). Keep the existing logic.
3. **Route row.** A black rounded row "● 7 MIN TO A12 · VIA LIFT" with "MAP ›" on the right. It opens the Map tab. Walking minutes come from `walkMinutes.json`.
4. **The old mini-map card is removed.** Delete `MiniMapCard` and any other component that is no longer used.
5. **Search + filter button.**
   - The search input has the placeholder "Food, shops, toilets…" and filters places by name and category, live.
   - The filter button is a 48×48 square with a 3px layer shadow. When the filters are open, it turns blue.
   - It toggles a row of chips: "Open now", "Fits my time", "Step-free", "€ Budget".
   - Default on: Open now, Fits my time, and Step-free only if the user has the wheelchair need.
   - An active chip has a blue soft background, a blue border and a "✓ " prefix.
6. **Categories.** A horizontal `ScrollView` of round 60px buttons with a label under each: All, Food, Coffee, Duty free, Pharmacy, Toilets, Assistance, Lounge, Kids, Charging. Each has its own colours (see below). The selected one gets a 3px blue border, a soft blue outer ring and a blue bold label. When "All" is selected, its circle turns black with a white icon. Selecting a category filters every section.
7. **Sections.** Each section has a 20px bold title, an optional grey subtitle with a blue "✦", "See all ›" on the right, and a horizontal `ScrollView` of cards:
   - **Near you**: sorted by `walkMinutes`.
   - **On your way to A12** (gate from the flight), with the subtitle "No detour — you pass these anyway": only places with `onRouteToGate`.
   - **Recommended for you**, with the subtitle "Based on your flight, time and step-free needs": step-free places first if the user needs a wheelchair, then by best fit. Show at most 5.
   - Hide a section when it has no places after filtering. When everything is hidden, show a small empty state: "Nothing fits right now" and a text button "Clear filters".
   - "See all ›" opens a simple new screen `src/app/places.tsx`. It shows the same section as a vertical list, using the existing `PlaceRow` style, and has a back button.

## Step 4 — place card (`src/components/PlaceCard.tsx`)

- Width 196.
- **Top tile:** height 112, radius 20, the category background colour, and the category icon (40px) in the centre. A big faded copy of the same icon (about 100px, opacity 0.15) is cut off at the bottom-right corner.
- **Top-left white badge** (mono, 9.5px):
  - `"✓ FITS · 20 MIN"` in green `#15803D`;
  - `"⏱ TIGHT · 60 MIN"` in orange `#B45309`.
  - Places with `"no"` are hidden when "Fits my time" is on, and shown without a badge when it is off.
- **Bottom-right black badge:** `"2 MIN"` (the walking time).
- **Under the tile:**
  - the name (15px bold, one line, ellipsis);
  - a mono grey line: `OPEN TIL 21:00 · STEP-FREE`, with STEP-FREE in purple `#6D28D9`, or the `note`.
- **Press:** scale 0.98 and open the Map tab.
- **No photos.**

## Step 5 — category colours

Add these to `src/colors.js` and use them for the category circles and card tiles:

| Category | Background | Icon |
|---|---|---|
| food | #FFE6D9 | #C2410C |
| coffee | #F3E4D4 | #8A4B12 |
| shop | #FDE7F3 | #BE185D |
| pharmacy | #DCFCE7 | #15803D |
| wc | #EAF0FF | #2557F5 |
| assist | #EFEAFE | #6D28D9 |
| lounge | #E0F2FE | #0369A1 |
| kids | #FFF1BF | #8A6500 |
| charge | #E7E4DD | #4A4740 |
| bakery | #FFEBC2 | #A16207 |

Add the missing icons to the existing `Icon` component. Use the SVG paths from the mockup: grid, food, coffee, shop bag, plus, wheelchair, lounge sofa, kid, bolt, bakery. For `wc`, show the text "WC".

## Step 6 — animation

- Use `FadeInUp` for each block with a growing delay, like in the other screens.
- The time bar grows from the left.
- Category press: scale 0.93.
- The filter chips row fades in when it opens.

## Step 7 — check and report

1. `npx tsc --noEmit` with zero errors, then commit.
2. Write a short report in Ukrainian:
   - changed and new files;
   - which place fields the backend must send (`category`, `walkMinutes`, `openUntil`, `stepFree`, `onRouteToGate`, `priceLevel`);
   - anything you could not match.
   Remind me that nothing was pushed.

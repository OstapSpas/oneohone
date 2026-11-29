/**
 * Design tokens mapped 1:1 from DESIGN.md §2/§3.
 * Visual source of truth: the approved Figma file — never invent values here.
 * Tailwind classes in tailwind.config.js mirror these; use classes in components,
 * this module exists for values Tailwind can't express (LetterSpacing, radii, shadows).
 */

export const colors = {
  paper: "#F1F0ED",
  roof: "#FFFFFF",
  wallSouth: "#D2D0CA",
  wallEast: "#DAD8D2",
  hairline: "#C7C5BF",
  inkPrimary: "#23272B",
  inkSecondary: "#6E7276",
  inkTertiary: "#9A9DA1",
  accentNav: "#1E56E8",
  accentSoft: "#E7EDFC",
  divider: "#ECEAE6",
  cameraViewport: "#191C1F",
} as const;

/** Route cord: white casing + accent core, round caps (DESIGN.md §4). */
export const cord = {
  casingWidth: 7,
  coreWidth: 3.5,
  casing: "#FFFFFF",
  core: colors.accentNav,
  /** Off-level segments: dasharray 2 8, 60% opacity */
  dashedPattern: "2 8",
  offLevelOpacity: 0.6,
  /** Walked portion of an active route */
  walkedCore: colors.inkTertiary,
} as const;

/** Screen metrics: the Figma frames are 390×844 — the design pixel space. */
export const screen = {
  width: 390,
  height: 844,
  sideMargin: 16,
  cardWidth: 358,
  /** Cards/toasts bottom edge — 15 px frame margin */
  bottomEdge: 829,
} as const;

/** Radii per DESIGN.md §5 (chips 999, cards 16, sheets 20, buttons 10, banner 14). */
export const radii = {
  chip: 999,
  card: 16,
  sheet: 20,
  button: 10,
  banner: 14,
  floatingControl: 12,
} as const;

/** Card shadow per DESIGN.md §5. */
export const cardShadow = {
  shadowColor: "#141517",
  shadowOpacity: 0.1,
  shadowRadius: 15,
  shadowOffset: { width: 0, height: 10 },
  elevation: 6,
} as const;

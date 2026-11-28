/**
 * Map annotation text layers — transcribed 1:1 from the approved Figma frames
 * ("Map — Rest" 3:14 for L1, "Map — Floor select (L0)" 23:2 for L0). The plan
 * SVGs are geometry-only; these labels are runtime-rendered in the WebView so
 * they get the real Fragment Mono webfont. x/y = top-left of the text in
 * design-frame pixels (same space as Place.x/y). Gate numbers are NOT here —
 * they render as the clickable gate place markers at the same stations.
 */

export interface PlanLabel {
  t: string;
  x: number;
  y: number;
  /** font size (Fragment Mono) */
  s: number;
  /** letter-spacing px */
  ls?: number;
  /** token color */
  c: string;
}

const N_LABEL: PlanLabel = { t: "N", x: 365.5, y: 114, s: 7, c: "#6E7276" };

const SKYCOURT: PlanLabel = { t: "SKYCOURT", x: 254, y: 312.5, s: 9, ls: 1.5, c: "#9A9DA1" };
const T2A_L1: PlanLabel = { t: "TERMINAL 2A", x: 66.5, y: 423, s: 8, ls: 1.2, c: "#9A9DA1" };
const T2B_L1: PlanLabel = { t: "TERMINAL 2B", x: 230.5, y: 467, s: 8, ls: 1.2, c: "#9A9DA1" };

export const PLAN_LABELS: Record<number, PlanLabel[]> = {
  1: [
    N_LABEL,
    { t: "PIER A · SCHENGEN", x: 181, y: 284, s: 7, ls: 1, c: "#6E7276" },
    { t: "PIER B · NON-SCHENGEN", x: 16.5, y: 302, s: 7, ls: 1, c: "#6E7276" },
    { t: "SECURITY", x: 177, y: 306, s: 6.5, ls: 0.8, c: "#9A9DA1" },
    SKYCOURT,
    { t: "PASSPORT CONTROL", x: 211.5, y: 438, s: 6.5, ls: 0.8, c: "#9A9DA1" },
    T2A_L1,
    T2B_L1,
  ],
  0: [
    N_LABEL,
    SKYCOURT,
    { t: "TERMINAL 2A", x: 66.5, y: 410, s: 8, ls: 1.2, c: "#9A9DA1" },
    { t: "TERMINAL 2B", x: 230.5, y: 455, s: 8, ls: 1.2, c: "#9A9DA1" },
    { t: "CHECK-IN", x: 79, y: 436, s: 7, ls: 1, c: "#6E7276" },
    { t: "ARRIVALS", x: 229, y: 438, s: 7, ls: 1, c: "#6E7276" },
    { t: "BAGGAGE CLAIM", x: 229.5, y: 482, s: 7, ls: 1, c: "#6E7276" },
    { t: "GROUND LEVEL · SCHEMATIC ZONES", x: 16, y: 810, s: 7, ls: 0.8, c: "#9A9DA1" },
  ],
  2: [
    { t: "MEZZANINE · SKYCOURT", x: 16, y: 813, s: 7, ls: 0.8, c: "#9A9DA1" },
  ],
};

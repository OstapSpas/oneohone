/**
 * Plan underlay for floor 2 (mezzanine · SkyCourt) — exported from the approved
 * Figma file (node 89:176, "Plan · L2", section 01). Minimal level: the
 * SkyCourt volume only (shadow, walls, roof, inset outline), matching the
 * verified L1 geometry at the same frame coordinates.
 *
 * The mono caption is NOT baked into the SVG: text inside an SVG-as-image
 * cannot use the host document's webfonts, so it is drawn at runtime by the
 * plan module from plan-labels.ts with the inlined Fragment Mono face.
 *
 * Design-frame pixel space: 390 x 844, origin top-left. Place.x/y are
 * coordinates in this same space, so the overlay maps 1:1 onto CRS.Simple.
 * Rendered inline in the Leaflet WebView — do not edit by hand.
 */

export const PLAN_L2 = {
  floor: 2,
  width: 390,
  height: 844,
  svg: `<svg width="1170" height="2532" viewBox="0 0 390 844" fill="none" xmlns="http://www.w3.org/2000/svg"><g filter="url(#filter0_f_89_176)"><path d="M302.5 273.8L371.3 315L367.4 397.5L305.3 447L225.5 438.8L178.8 367.3L218.9 312.3L302.5 273.8Z" fill="#E6E4DF"/></g><path d="M367.4 390.5L305.3 440V447.7L367.4 398.2V390.5Z" fill="#DAD8D2"/><path d="M305.3 440L225.5 431.8V439.5L305.3 447.7V440Z" fill="#D2D0CA"/><path d="M225.5 431.8L178.8 360.3V368L225.5 439.5V431.8Z" fill="#D2D0CA"/><path d="M302.5 266.8L371.3 308L367.4 390.5L305.3 440L225.5 431.8L178.8 360.3L218.9 305.3L302.5 266.8Z" fill="white" stroke-width="0.8" stroke-linejoin="round" stroke="#C7C5BF"/><path d="M299.1 280.2L357.6 315.3L354.3 385.4L301.5 427.5L233.7 420.4L193.9 359.7L228.1 312.9L299.1 280.2Z" stroke-width="0.8" stroke-linejoin="round" stroke="#C7C5BF"/><defs><filter id="filter0_f_89_176" x="175.8" y="270.8" width="198.5" height="179.2" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur stdDeviation="1.5" result="effect1_foregroundBlur_89_176"/></filter></defs></svg>`,
} as const;

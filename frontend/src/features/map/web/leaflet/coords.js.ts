/**
 * WebView-side coordinate helper — the single source of truth for the
 * design-pixel ⇄ CRS.Simple latlng transform.
 *
 * Invariant (verified against Gate A12 (61.1, 145.9) and You (286, 346) from
 * the approved design): a design-frame pixel (x, y) is latlng (H − y, x),
 * because CRS.Simple puts lat 0 at the BOTTOM of the screen while the design
 * frame counts y from the TOP. The plan overlay bounds [[0,0],[H,W]] render
 * the SVG upright 1:1, so this transform keeps markers aligned with it.
 */
export const COORDS_JS = `
(function () {
  'use strict';
  var H = 844; // design-frame height (all plans share it)

  window.__budmapLL = function (p) {
    return [H - p.y, p.x];
  };

  window.__budmapPt = function (latlng) {
    return { x: latlng.lng, y: H - latlng.lat };
  };

  window.__budmapBounds = function (p, pad) {
    return [
      [H - (p.y + pad), p.x - pad],
      [H - (p.y - pad), p.x + pad],
    ];
  };
})();
`;

/**
 * WebView-side main module — map init (CRS.Simple over the plan pixel space),
 * module wiring, focus/viewport handling and manual-position taps.
 *
 * Coordinate invariant (see coords.js.ts): with CRS.Simple and overlay
 * bounds [[0,0],[H,W]], a design-frame pixel (x, y) is latlng (H − y, x) —
 * verified against Gate A12 (61.1, 145.9) from the approved design.
 */
export const MAIN_JS = `
(function () {
  'use strict';
  var map = L.map('map', {
    crs: L.CRS.Simple,
    zoomControl: false,
    attributionControl: false,
    // exact fit: the approved 390 × 844 frame should fill the available
    // viewport instead of snapping to 0.25 zoom steps and leaving a margin
    zoomSnap: 0,
    zoomDelta: 0.25,
    minZoom: -2,
    maxZoom: 2,
    zoomAnimation: true,
  });
  window.__budmapMap = map;

  // The plan frame is the viewport anchor: keep it fitted and centred after
  // every layout change (app boot, browser chrome, rotation, resized iframe).
  // Without this the container grows but Leaflet keeps the old size, and the
  // plan/markers drift away from the chrome anchored to the screen edges.
  var frameRaf = 0;
  var frameW = -1, frameH = -1;
  function fitFrame() {
    frameRaf = 0;
    map.invalidateSize({ animate: false, pan: false });
    // Re-fit only on a real layout change. Browsers fire resize events
    // (visualViewport during page pinch-zoom, UI chrome transitions) without
    // touching the map container's layout size; re-fitting then would yank
    // the user's pan/zoom — and the whole plan+markers view — back to the
    // fitted frame in the middle of an interaction.
    var el = document.getElementById('map');
    var w = el ? el.clientWidth : 0;
    var h = el ? el.clientHeight : 0;
    if (w === frameW && h === frameH) return;
    frameW = w;
    frameH = h;
    map.fitBounds([[0, 0], [844, 390]], { animate: false });
  }
  function scheduleFit() {
    if (frameRaf) return;
    frameRaf = window.requestAnimationFrame(fitFrame);
  }

  fitFrame();
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(scheduleFit).observe(document.getElementById('map'));
  }
  window.addEventListener('resize', scheduleFit);
  window.addEventListener('orientationchange', scheduleFit);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleFit);
  }

  var manualMode = false;
  var pendingTap = null;
  function cancelPendingTap() { if (pendingTap !== null) clearTimeout(pendingTap); pendingTap = null; }
  window.__budmapCancelPendingTap = cancelPendingTap;
  window.__budmapOn('setManualMode', function (msg) { cancelPendingTap(); manualMode = msg.enabled; });
  window.__budmapManualTap = function (e) {
    if (!manualMode) return false;
    var latlng = e.originalEvent
      ? map.mouseEventToLatLng(e.originalEvent) : e.latlng;
    var pt = window.__budmapPt(latlng);
    window.__budmapPost({ type: 'tapMap', x: Math.round(pt.x), y: Math.round(pt.y), floor: window.__budmapActiveFloor() });
    return true;
  };
  map.on('click', function (e) {
    if (window.__budmapManualTap(e)) return;
    cancelPendingTap();
    if (e.originalEvent && e.originalEvent.detail > 1) return;
    var pt = window.__budmapPt(e.latlng);
    var floor = window.__budmapActiveFloor();
    pendingTap = setTimeout(function () {
      pendingTap = null;
      window.__budmapPost({ type: 'tapMap', x: Math.round(pt.x), y: Math.round(pt.y), floor: floor });
    }, 300);
  });
  map.on('dblclick dragstart zoomstart', cancelPendingTap);

  // Selection emphasis comes from marker styling alone — the map framing stays
  // exactly as the approved frames (no fly-to / zoom on select or localize).
  window.__budmapOn('focus', function () { /* map framing stays static */ });

  window.__budmapOn('setCurrentNode', function () { /* Stage 4: walked split */ });
})();
`;

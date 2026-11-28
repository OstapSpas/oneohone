/**
 * WebView-side plan module — one Leaflet ImageOverlay per floor, swapped by
 * setFloor. Plans are inlined 3× SVGs in design-frame pixel space; with
 * CRS.Simple the overlay bounds [[0,0],[H,W]] render the SVG 1:1, so a plan
 * pixel (x, y) is exactly latlng (H − y, x) (see coords.js.ts).
 * Zone/gate annotation text layers (plan-labels.ts, transcribed from the
 * approved frames) are runtime divIcon labels so they get the real Fragment
 * Mono webfont — text inside SVG-as-image cannot.
 */
export const PLAN_JS = `
(function () {
  'use strict';
  var overlays = {};   // floor -> L.ImageOverlay
  var labelLayers = {}; // floor -> L.LayerGroup of annotation labels
  var active = null;   // floor currently shown

  window.__budmapPlanLabels = function (labels) {
    Object.keys(labels).forEach(function (k) {
      var floor = Number(k);
      var group = L.layerGroup();
      labels[k].forEach(function (l) {
        var style = 'font-size:' + l.s + 'px;' +
          (l.ls ? 'letter-spacing:' + l.ls + 'px;' : '') +
          'color:' + l.c + ';';
        group.addLayer(L.marker(window.__budmapLL(l), {
          icon: L.divIcon({
            className: 'plan-label',
            html: '<span style="' + style + '">' + l.t + '</span>',
            iconSize: null,
          }),
          interactive: false,
          keyboard: false,
        }));
      });
      labelLayers[floor] = group;
    });
  };

  window.__budmapPlans = function (plans) {
    plans.forEach(function (p) {
      var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.svg);
      overlays[p.floor] = L.imageOverlay(url, [[0, 0], [p.height, p.width]], {
        interactive: false,
        className: 'plan-overlay',
        zIndex: 1,
      });
    });
  };

  window.__budmapSetFloor = function (floor) {
    if (active === floor) return;
    var m = window.__budmapMap;
    Object.keys(overlays).forEach(function (k) {
      var f = Number(k);
      if (f === floor) overlays[k].addTo(m);
      else m.removeLayer(overlays[k]);
      if (labelLayers[f]) {
        if (f === floor) labelLayers[f].addTo(m);
        else m.removeLayer(labelLayers[f]);
      }
    });
    active = floor;
  };

  window.__budmapActiveFloor = function () { return active; };

  window.__budmapOn('setFloor', function (msg) {
    window.__budmapSetFloor(msg.floor);
  });
})();
`;

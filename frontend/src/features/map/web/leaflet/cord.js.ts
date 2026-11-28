/**
 * WebView-side cord module — the route path as white-casing + blue-core
 * polylines (DESIGN.md §4). Off-level segments render dashed (2 8, 60%).
 * Walked segments (setWalkedIndex) turn gray. Level-change nodes in the path
 * render the rounded-square transition markers with captions.
 */
export const CORD_JS = `
(function () {
  'use strict';
  var map = function () { return window.__budmapMap; };
  var layer = null;
  var transitions = null;   // level-change markers layer
  var route = null;
  var floor = 0;
  var walkedIdx = -1;       // index of last walked point in route.path
  var transitionKinds = null; // per-transition 'lift' | 'escalator' (RN-computed)
  var txIdx = 0;

  function render() {
    var m = map();
    if (layer) { m.removeLayer(layer); layer = null; }
    if (transitions) { m.removeLayer(transitions); transitions = null; }
    if (!m || !route || !route.path || route.path.length < 2) return;
    layer = L.layerGroup();
    transitions = L.layerGroup();

    // split the path into per-floor runs (shared point at floor changes)
    var runs = [];
    var run = [{ pt: route.path[0], idx: 0 }];
    for (var i = 1; i < route.path.length; i++) {
      if (route.path[i].floor !== route.path[i - 1].floor) {
        run.push({ pt: route.path[i], idx: i });
        runs.push(run);
        run = [{ pt: route.path[i], idx: i }];
      } else {
        run.push({ pt: route.path[i], idx: i });
      }
    }
    runs.push(run);

    runs.forEach(function (seg) {
      var latlngs = seg.map(function (p) { return window.__budmapLL(p.pt); });
      var offLevel = seg[0].pt.floor !== floor;
      // split into walked / remaining sub-ranges by global index
      var ranges = [];
      var cur = [seg[0]];
      for (var j = 1; j < seg.length; j++) {
        var wasWalked = cur[cur.length - 1].idx <= walkedIdx;
        var isWalked = seg[j].idx <= walkedIdx;
        if (isWalked !== wasWalked && j < seg.length - 1) {
          ranges.push({ pts: cur, walked: wasWalked });
          cur = [seg[j - 1], seg[j]];
        } else {
          cur.push(seg[j]);
        }
      }
      ranges.push({ pts: cur, walked: cur[cur.length - 1].idx <= walkedIdx });

      ranges.forEach(function (r) {
        var lls = r.pts.map(function (p) { return window.__budmapLL(p.pt); });
        var coreColor = r.walked ? '#C7C5BF' : '#1E56E8';
        L.polyline(lls, {
          color: '#FFFFFF',
          weight: 7,
          opacity: offLevel ? 0.6 : 1,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(layer);
        L.polyline(lls, {
          color: coreColor,
          weight: 3.5,
          opacity: offLevel ? 0.6 : 1,
          dashArray: offLevel ? '2 8' : null,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(layer);
      });
    });

    // level-change transition markers at floor boundaries
    txIdx = 0;
    for (var k = 1; k < route.path.length; k++) {
      if (route.path[k].floor !== route.path[k - 1].floor) {
        addTransition(route.path[k - 1], route.path[k].floor);
        addTransition(route.path[k], route.path[k - 1].floor);
      }
    }
    layer.addTo(m);
    transitions.addTo(m);
  }

  function addTransition(pt, targetFloor) {
    var kind = transitionKinds && transitionKinds[txIdx] === 'lift' ? 'lift' : 'esc';
    txIdx++;
    var isLift = kind === 'lift';
    var square = '<span class="tx-sq' + (isLift ? '' : ' tx-sq--esc') + '">' +
      (isLift ? 'L' : '&#8776;') + '</span>';
    L.marker(window.__budmapLL(pt), {
      icon: L.divIcon({ className: 'tx-wrap', html: square, iconSize: null }),
      interactive: false,
      keyboard: false,
    }).addTo(transitions);
    var cap = L.marker(window.__budmapLL(pt), {
      icon: L.divIcon({
        className: 'tx-cap',
        html: '<span>' + (isLift ? 'Lift' : 'Escalator') + ' · to L' + targetFloor + '</span>',
        iconSize: null,
      }),
      interactive: false,
      keyboard: false,
    }).addTo(transitions);
  }

  window.__budmapOn('setRoute', function (msg) {
    route = msg.route;
    transitionKinds = msg.transitionKinds || null;
    render();
  });

  window.__budmapOn('setFloor', function (msg) {
    floor = msg.floor;
    render();
  });

  window.__budmapOn('setWalkedIndex', function (msg) {
    walkedIdx = msg.index;
    render();
  });
})();
`;

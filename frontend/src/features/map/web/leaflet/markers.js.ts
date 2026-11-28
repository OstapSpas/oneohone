/**
 * WebView-side markers module — amenity/gate markers, labels, the you-marker
 * and highlight/dim states (DESIGN.md §4: white circles, hairline stroke,
 * ink core; accent core + halo when selected; non-route markers dim to ~40%
 * when a route or deep selection is active; ghost you-marker on other floors).
 * Amenity labels collide-hide (greedy) so labels never overlap.
 */
export const MARKERS_JS = `
(function () {
  'use strict';
  var map = function () { return window.__budmapMap; };
  var layer = null;        // L.LayerGroup of place markers
  var you = null;          // you-marker layer
  var youLabel = null;     // ghost floor tag
  var places = [];
  var highlightIds = [];
  var selectedId = null;
  var dimOthers = false;   // route active or place sheet open
  var floor = 0;
  var current = null;      // { x, y, floor }
  var route = null;        // active route (for the destination callout)
  var callout = null;      // destination callout marker
  var byId = {};           // placeId → place (in-place selection updates)
  var collideHide = {};    // placeId → label overlaps an earlier label

  function circleHtml(size, core, coreColor) {
    var pad = (size - core) / 2;
    return '<span class="mk" style="width:' + size + 'px;height:' + size + 'px;' +
      '"><span class="mk-core" style="width:' + core + 'px;height:' + core +
      'px;margin:' + pad + 'px;background:' + coreColor + ';"></span></span>';
  }

  function placeIcon(p) {
    var isSelected = p.id === selectedId;
    if (p.category === 'gate') {
      // gates render as mono station labels anchored top-left at the exact
      // Figma text position, no circle (reference style)
      var station = p.name.replace(/^gate\\s+/i, '');
      return L.divIcon({
        className: 'gate-label' + (isSelected ? ' gate-label--sel' : ''),
        html: '<span>' + station + '</span>',
        iconSize: null,
      });
    }
    // labelHidden places (e.g. the WC dot in the rest frame) render a smaller
    // dot with no text label, exactly as the approved design shows (12px/5.3)
    var size = isSelected ? 16 : (p.labelHidden ? 12 : 14);
    var core = isSelected ? 7 : (p.labelHidden ? 5.3 : 6.2);
    var label = p.labelHidden ? '' : '<span class="mk-label">' + p.name + '</span>';
    return L.divIcon({
      className: 'place-mk' +
        (p.labelSide === 'left' ? ' place-mk--label-left' : '') +
        (isSelected ? ' place-mk--sel' : ''),
      html: circleHtml(size, core, isSelected ? '#1E56E8' : '#23272B') +
        label,
      iconSize: null,
    });
  }

  // The invisible hit areas are large; when two adjacent fingers' targets
  // overlap, Leaflet hands the click to the topmost marker. Pick the marker
  // nearest the tap instead, so the dot actually under the finger wins.
  function nearestTo(e, p) {
    // Leaflet reports a marker click's latlng as the marker's own position,
    // so derive the real tap point from the DOM event instead.
    var m = map();
    var ev = e.originalEvent;
    var pt = (m && ev)
      ? window.__budmapPt(m.containerPointToLatLng(m.mouseEventToContainerPoint(ev)))
      : { x: p.x, y: p.y };
    var isGate = p.category === 'gate';
    var best = p, bestD = Infinity;
    places.forEach(function (q) {
      if (q.floor !== floor) return;
      if ((q.category === 'gate') !== isGate) return;
      var dx = q.x - pt.x, dy = q.y - pt.y;
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = q; }
    });
    return best;
  }

  // Update one existing marker's selected styling in place. Selecting a place
  // used to remove/recreate the whole marker layer, which made each tap rebuild
  // every icon and label in the WebView.
  function paintMarker(mk, p) {
    var el = mk.getElement && mk.getElement();
    if (!el) return;
    var isSel = p.id === selectedId;
    if (p.category === 'gate') {
      el.classList.toggle('gate-label--sel', isSel);
      return;
    }
    el.classList.toggle('place-mk--sel', isSel);
    var size = isSel ? 16 : (p.labelHidden ? 12 : 14);
    var core = isSel ? 7 : (p.labelHidden ? 5.3 : 6.2);
    var dot = el.querySelector('.mk');
    var inner = el.querySelector('.mk-core');
    if (dot) {
      dot.style.width = size + 'px';
      dot.style.height = size + 'px';
    }
    if (inner) {
      inner.style.width = core + 'px';
      inner.style.height = core + 'px';
      inner.style.margin = ((size - core) / 2) + 'px';
      inner.style.background = isSel ? '#1E56E8' : '#23272B';
    }
    var lab = el.querySelector('.mk-label');
    if (lab) {
      if (isSel || !collideHide[p.id]) lab.classList.remove('mk-label--hide');
      else lab.classList.add('mk-label--hide');
    }
  }

  function render() {
    var m = map();
    if (layer) { m.removeLayer(layer); layer = null; }
    if (!m) return;
    layer = L.layerGroup();
    byId = {};
    collideHide = {};
    var placed = []; // label boxes for collision hiding {x0,y0,x1,y1}
    places.forEach(function (p) {
      if (p.floor !== floor) return;
      byId[p.id] = p;
      var marker = L.marker(window.__budmapLL(p), {
        icon: placeIcon(p),
        keyboard: false,
        __placeId: p.id,
      });
      marker.on('click', function (e) {
        window.__budmapCancelPendingTap();
        if (window.__budmapManualTap(e)) return;
        // a label belongs to its own marker even where hit boxes overlap
        var el = e.originalEvent && e.originalEvent.target;
        var onLabel = el && el.closest && el.closest('.mk-label');
        var target = onLabel ? p : nearestTo(e, p);
        window.__budmapPost({ type: 'selectPlace', placeId: target.id });
      });
      marker.addTo(layer);
      if (p.category !== 'gate' && !p.labelHidden) {
        // approximate label box: label sits right of the dot, ~5.6px/char at 10px
        var w = p.name.length * 5.6 + 10;
        var x = p.x + 8, y0 = p.y - 6, y1 = p.y + 6;
        var overlaps = placed.some(function (b) {
          return x < b.x1 && x + w > b.x0 && y0 < b.y1 && y1 > b.y0;
        });
        if (overlaps) collideHide[p.id] = true;
        if (!(overlaps && p.id !== selectedId)) {
          placed.push({ x0: x, x1: x + w, y0: y0, y1: y1 });
        }
      }
    });
    layer.addTo(m);
    // Marker icon elements only exist once the layer is attached to the map,
    // so the collision-hidden state must be applied here — applying it inside
    // the build loop was a silent no-op (getElement() was still undefined) and
    // labels only disappeared after the next selection repaint, which made
    // labels pop in and out during interactions.
    layer.eachLayer(function (mk) {
      var p = byId[mk.options.__placeId];
      if (!p || p.category === 'gate' || p.labelHidden || p.id === selectedId) return;
      if (!collideHide[p.id]) return;
      var el = mk.getElement && mk.getElement();
      var lab = el && el.querySelector('.mk-label');
      if (lab) lab.classList.add('mk-label--hide');
    });
    applyDim();
  }

  function applyDim() {
    if (!layer) return;
    // dim non-kept markers when a route is active OR a filter/chat highlight
    // narrows the map (DESIGN.md §4)
    var dim = dimOthers || highlightIds.length > 0;
    layer.eachLayer(function (mk) {
      var el = mk.getElement && mk.getElement();
      if (!el) return;
      var id = mk.options.__placeId;
      var keep = id === selectedId || highlightIds.indexOf(id) !== -1;
      el.classList.toggle('mk-dim', dim && !keep);
    });
  }

  function renderCallout() {
    var m = map();
    if (!m) return;
    if (callout) { m.removeLayer(callout); callout = null; }
    if (!route || !route.path || route.path.length === 0) return;
    var destNode = route.path[route.path.length - 1];
    var dest = null;
    places.forEach(function (p) {
      if (p.node_id === destNode && p.floor === floor) dest = p;
    });
    if (!dest) return;
    // destination callout per the nav frame: mono name + blue info line,
    // offset below-left of the station label (frame: GATE A12 at −18,+33)
    callout = L.marker(window.__budmapLL({ x: dest.x - 18, y: dest.y + 33 }), {
      icon: L.divIcon({
        className: 'nav-callout',
        html: '<span class="nc-name">' + dest.name.toUpperCase() + '</span>' +
          '<span class="nc-sub">DESTINATION · ' + (route.minutes || '?') + ' MIN</span>',
        iconSize: null,
      }),
      interactive: false,
      keyboard: false,
    }).addTo(m);
  }

  window.__budmapOn('setPlaces', function (msg) {
    places = msg.places || [];
    window.__budmapPlaces = places; // for focus lookups in main.js
    render();
    renderCallout();
  });

  window.__budmapOn('setRoute', function (msg) {
    route = msg.route || null;
    renderCallout();
  });

  window.__budmapOn('highlight', function (msg) {
    highlightIds = msg.ids || [];
    applyDim();
  });

  window.__budmapOn('select', function (msg) {
    var prevId = selectedId;
    selectedId = msg.placeId;
    dimOthers = !!msg.dimOthers;
    if (!layer) { render(); return; }
    // Only the previous and the new selection changed appearance; repainting
    // every marker on each tap caused needless DOM work while selecting.
    if (prevId !== selectedId) {
      layer.eachLayer(function (mk) {
        var id = mk.options.__placeId;
        if (id === selectedId || id === prevId) {
          var p = byId[id];
          if (p) paintMarker(mk, p);
        }
      });
    }
    applyDim();
  });

  window.__budmapOn('setFloor', function (msg) {
    floor = msg.floor;
    render();
    renderYou();
    renderCallout();
  });

  window.__budmapOn('setCurrent', function (msg) {
    current = msg.current;
    renderYou();
  });

  function renderYou() {
    var m = map();
    if (!m) return;
    if (you) { m.removeLayer(you); you = null; }
    if (youLabel) { m.removeLayer(youLabel); youLabel = null; }
    if (!current) return;
    var ghost = current.floor !== floor;
    var html = '<span class="you-halo"></span>' +
      '<span class="you-mk' + (ghost ? ' you-mk--ghost' : '') + '">' +
      '<span class="you-core"></span></span>';
    you = L.marker(window.__budmapLL(current), {
      icon: L.divIcon({ className: 'you-wrap', html: html, iconSize: null }),
      interactive: false,
      keyboard: false,
    }).addTo(m);
    if (ghost) {
      youLabel = L.marker(window.__budmapLL(current), {
        icon: L.divIcon({
          className: 'you-floor-tag',
          html: '<span>YOU · L' + current.floor + '</span>',
          iconSize: null,
        }),
        interactive: false,
        keyboard: false,
      }).addTo(m);
    }
  }
})();
`;

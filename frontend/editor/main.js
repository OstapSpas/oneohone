import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './editor.css';
import { PLAN_L0 } from '../src/data/map/plan-l0';
import { PLAN_L1 } from '../src/data/map/plan-l1';
import { PLAN_L2 } from '../src/data/map/plan-l2';
import placesData from '../src/data/places.json';
import graphData from '../src/data/graph.json';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PLAN_H = 844;
const PLAN_W = 390;
const PLANS = { 0: PLAN_L0, 1: PLAN_L1, 2: PLAN_L2 };

const CATEGORIES = [
  'food', 'cafe', 'toilet', 'pharmacy', 'gate', 'info', 'prm_assist', 'atm',
  'shop', 'lounge', 'seating', 'security', 'passport', 'exit',
  'luggage_storage', 'medical',
];
const ZONES = ['landside', 'airside_schengen', 'airside_non_schengen'];
const EDGE_KINDS = ['walk', 'lift', 'escalator'];

const CATEGORY_COLORS = {
  food: '#E8734A',
  cafe: '#C77B3F',
  toilet: '#6B7A8F',
  pharmacy: '#3FA45B',
  gate: '#1E56E8',
  info: '#7A5FB8',
  prm_assist: '#B85FA8',
  atm: '#5B8A72',
  shop: '#D4A017',
  lounge: '#8A6D3B',
  seating: '#9A9A9A',
  security: '#C24A4A',
  passport: '#4A6BC2',
  exit: '#3B9E8E',
  luggage_storage: '#7B6B8F',
  medical: '#D05070',
};

// ---------------------------------------------------------------------------
// State (deep copy — the imported module objects are never mutated)
// ---------------------------------------------------------------------------

const state = {
  places: structuredClone(placesData),
  nodes: structuredClone(graphData.nodes),
  edges: structuredClone(graphData.edges),
  floor: 1,
  mode: 'select', // select | add | connect
  selectedId: null, // place id
  connectFirst: null, // node id of first marker clicked in connect mode
  editing: null, // 'new' | place id while form is open
  pendingPos: null, // design-frame {x, y} for the place being added
  pendingNodeId: null, // node id created for the pending new place
};

const nodeById = () => {
  const m = new Map();
  for (const n of state.nodes) m.set(n.id, n);
  return m;
};
const placeByNodeId = () => {
  const m = new Map();
  for (const p of state.places) m.set(p.node_id, p);
  return m;
};
const r1 = (v) => Math.round(v * 10) / 10;

// Design frame (y down, origin top-left) <-> Leaflet CRS.Simple latlng (y up)
const toLatLng = (p) => L.latLng(PLAN_H - p.y, p.x);
const toDesign = (ll) => ({ x: r1(ll.lng), y: r1(PLAN_H - ll.lat) });

// ---------------------------------------------------------------------------
// Map + layers
// ---------------------------------------------------------------------------

const map = L.map('map', { crs: L.CRS.Simple, minZoom: -2, maxZoom: 4 });
map.fitBounds([[0, 0], [PLAN_H, PLAN_W]], { padding: [20, 20] });
L.control.scale({ imperial: false }).addTo(map);

const overlayLayer = L.layerGroup().addTo(map);
const edgeLayer = L.layerGroup().addTo(map);
const markerLayer = L.layerGroup().addTo(map);

let currentOverlay = null;

function floorPlanDataUrl(floor) {
  const svg = PLANS[floor].svg;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function renderOverlay() {
  if (currentOverlay) overlayLayer.removeLayer(currentOverlay);
  currentOverlay = L.imageOverlay(floorPlanDataUrl(state.floor), [[0, 0], [PLAN_H, PLAN_W]]);
  overlayLayer.addLayer(currentOverlay);
}

// ---------------------------------------------------------------------------
// Markers
// ---------------------------------------------------------------------------

const markers = new Map(); // node_id -> L.Marker

function placeIcon(place, selected) {
  const color = CATEGORY_COLORS[place.category] || '#444';
  return L.divIcon({
    className: 'place-icon' + (selected ? ' selected' : ''),
    html:
      `<span class="pin" style="background:${color}"></span>` +
      `<span class="label">${escapeHtml(place.name || place.id)}</span>`,
    iconSize: [0, 0],
  });
}

function junctionIcon(nodeId, selected) {
  return L.divIcon({
    className: 'junction-icon' + (selected ? ' selected' : ''),
    html: '<span class="junction"></span>',
    iconSize: [0, 0],
    title: nodeId,
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderMarkers() {
  markerLayer.clearLayers();
  markers.clear();

  for (const p of state.places) {
    if (p.floor !== state.floor) continue;
    const node = nodeById().get(p.node_id);
    const marker = L.marker(toLatLng(p), {
      draggable: true,
      icon: placeIcon(p, state.selectedId === p.id),
      title: p.name,
    });
    marker.on('click', () => onMarkerClick(p.node_id));
    marker.on('dragend', (e) => {
      const pos = toDesign(e.target.getLatLng());
      p.x = pos.x;
      p.y = pos.y;
      if (node) {
        node.x = pos.x;
        node.y = pos.y;
      }
      drawEdges();
      renderList();
      log(`moved ${p.id} → (${p.x}, ${p.y})`);
    });
    markerLayer.addLayer(marker);
    markers.set(p.node_id, marker);
  }

  // Junction-only graph nodes (no place attached) — small draggable dots.
  const pByNodeFinal = placeByNodeId();
  for (const n of state.nodes) {
    if (n.floor !== state.floor) continue;
    if (pByNodeFinal.has(n.id)) continue; // place marker already covers it
    if (markers.has(n.id)) continue;
    const marker = L.marker(toLatLng(n), {
      draggable: true,
      icon: junctionIcon(n.id, state.connectFirst === n.id),
      title: n.id + (n.label ? ` · ${n.label}` : ''),
    });
    marker.on('click', () => onMarkerClick(n.id));
    marker.on('dragend', (e) => {
      const pos = toDesign(e.target.getLatLng());
      n.x = pos.x;
      n.y = pos.y;
      drawEdges();
      log(`moved junction ${n.id} → (${n.x}, ${n.y})`);
    });
    markerLayer.addLayer(marker);
    markers.set(n.id, marker);
  }
}

function onMarkerClick(nodeId) {
  if (state.mode === 'connect') {
    handleConnectClick(nodeId);
  } else {
    const p = state.places.find((pl) => pl.node_id === nodeId);
    if (p) selectPlace(p.id);
  }
}

// ---------------------------------------------------------------------------
// Edges
// ---------------------------------------------------------------------------

function edgeStyle(kind) {
  if (kind === 'lift') return { color: '#1E56E8', weight: 2, dashArray: '8 6', opacity: 0.9 };
  if (kind === 'escalator') return { color: '#1E56E8', weight: 2, dashArray: '2 6', opacity: 0.9 };
  return { color: '#8A8A8A', weight: 1.5, opacity: 0.8 };
}

function drawEdges() {
  edgeLayer.clearLayers();
  const nodes = nodeById();
  for (const e of state.edges) {
    const a = nodes.get(e.a);
    const b = nodes.get(e.b);
    if (!a || !b) continue;
    if (a.floor !== state.floor || b.floor !== state.floor) continue;
    L.polyline([toLatLng(a), toLatLng(b)], edgeStyle(e.kind)).addTo(edgeLayer);
  }
}

function hasEdge(a, b) {
  return state.edges.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
}

function toggleEdge(a, b, kind) {
  const idx = state.edges.findIndex(
    (e) => (e.a === a && e.b === b) || (e.a === b && e.b === a),
  );
  if (idx >= 0) {
    const [removed] = state.edges.splice(idx, 1);
    log(`edge removed: ${removed.a} — ${removed.b} (${removed.kind})`);
  } else {
    state.edges.push({ a, b, kind });
    log(`edge added: ${a} — ${b} (${kind})`);
  }
  drawEdges();
}

function handleConnectClick(nodeId) {
  if (state.connectFirst == null) {
    state.connectFirst = nodeId;
    renderMarkers();
    log(`connect: first marker ${nodeId} — click a second marker`);
    return;
  }
  if (state.connectFirst === nodeId) {
    state.connectFirst = null;
    renderMarkers();
    log('connect: cancelled');
    return;
  }
  toggleEdge(state.connectFirst, nodeId, document.getElementById('edge-kind').value);
  state.connectFirst = null;
  renderMarkers();
}

// ---------------------------------------------------------------------------
// Places CRUD
// ---------------------------------------------------------------------------

function selectPlace(id) {
  state.selectedId = id;
  const p = state.places.find((pl) => pl.id === id);
  if (p) openForm(p);
  else closeForm();
  renderList();
  renderMarkers();
}

function openForm(place) {
  state.editing = place ? place.id : 'new';
  const panel = document.getElementById('form-panel');
  panel.hidden = false;
  document.getElementById('form-title').textContent = place ? `Edit · ${place.name}` : 'New place';
  document.getElementById('f-name').value = place?.name ?? '';
  document.getElementById('f-category').value = place?.category ?? 'food';
  document.getElementById('f-zone').value = place?.zone ?? 'landside';
  document.getElementById('f-floor').value = place ? `L${place.floor}` : `L${state.floor}`;
  document.getElementById('f-hours').value = place?.hours ?? '';
  document.getElementById('f-delete').hidden = !place;
}

function closeForm() {
  state.editing = null;
  state.pendingPos = null;
  state.pendingNodeId = null;
  document.getElementById('form-panel').hidden = true;
}

function saveForm() {
  const name = document.getElementById('f-name').value.trim() || 'Unnamed place';
  const category = document.getElementById('f-category').value;
  const zone = document.getElementById('f-zone').value;
  const hours = document.getElementById('f-hours').value.trim();

  if (state.editing === 'new' && state.pendingPos) {
    const ts = Date.now();
    const id = `p_${ts}`;
    const nodeId = state.pendingNodeId || `n_${ts}`;
    state.pendingNodeId = nodeId;
    const place = {
      id,
      name,
      category,
      node_id: nodeId,
      x: state.pendingPos.x,
      y: state.pendingPos.y,
      floor: state.floor,
      zone,
      ...(hours ? { hours } : {}),
      source: 'editor',
    };
    state.places.push(place);
    if (!nodeById().has(nodeId)) {
      state.nodes.push({
        id: nodeId,
        x: place.x,
        y: place.y,
        floor: state.floor,
        label: name,
      });
    }
    state.selectedId = id;
    log(`place added: ${id} "${name}" @ L${state.floor} (${place.x}, ${place.y})`);
  } else if (state.editing) {
    const p = state.places.find((pl) => pl.id === state.editing);
    if (p) {
      p.name = name;
      p.category = category;
      p.zone = zone;
      if (hours) p.hours = hours;
      else delete p.hours;
      const node = nodeById().get(p.node_id);
      if (node) node.label = name;
      log(`place updated: ${p.id}`);
    }
  }
  closeForm();
  renderList();
  renderMarkers();
}

function deleteSelected() {
  const id = state.editing !== 'new' ? state.editing : state.selectedId;
  const idx = state.places.findIndex((p) => p.id === id);
  if (idx < 0) return;
  const [p] = state.places.splice(idx, 1);
  state.nodes = state.nodes.filter((n) => n.id !== p.node_id);
  const before = state.edges.length;
  state.edges = state.edges.filter((e) => e.a !== p.node_id && e.b !== p.node_id);
  log(`deleted ${p.id}; removed ${before - state.edges.length} touching edge(s)`);
  state.selectedId = null;
  state.connectFirst = null;
  closeForm();
  renderList();
  renderMarkers();
  drawEdges();
}

// ---------------------------------------------------------------------------
// Add-place mode
// ---------------------------------------------------------------------------

function onMapClick(e) {
  if (state.mode !== 'add') return;
  const pos = toDesign(e.latlng);
  state.pendingPos = pos;
  state.pendingNodeId = null;
  closeForm();
  state.pendingPos = pos;
  openForm(null);
  log(`add place: clicked design (${pos.x}, ${pos.y}) on L${state.floor} — fill the form and Save`);
}

// ---------------------------------------------------------------------------
// UI: list, toolbar, form
// ---------------------------------------------------------------------------

function renderList() {
  const list = document.getElementById('place-list');
  document.getElementById('list-title').textContent = `Places · L${state.floor}`;
  list.innerHTML = '';
  const items = state.places
    .filter((p) => p.floor === state.floor)
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const p of items) {
    const li = document.createElement('li');
    li.dataset.placeId = p.id;
    li.className = p.id === state.selectedId ? 'selected' : '';
    const dot = document.createElement('span');
    dot.className = 'list-dot';
    dot.style.background = CATEGORY_COLORS[p.category] || '#444';
    li.appendChild(dot);
    li.appendChild(document.createTextNode(p.name));
    li.addEventListener('click', () => {
      selectPlace(p.id);
      const m = markers.get(p.node_id);
      if (m) map.panTo(m.getLatLng());
    });
    list.appendChild(li);
  }
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = `No places on L${state.floor} yet.`;
    list.appendChild(li);
  }
}

function setMode(mode) {
  state.mode = mode;
  state.connectFirst = null;
  if (mode !== 'add') closeForm();
  document.querySelectorAll('#mode-group button').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  const container = document.getElementById('map');
  container.classList.toggle('mode-add', mode === 'add');
  container.classList.toggle('mode-connect', mode === 'connect');
  renderMarkers();
  log(`mode: ${mode}`);
}

function setFloor(floor) {
  state.floor = floor;
  state.connectFirst = null;
  closeForm();
  document.querySelectorAll('#floor-group button').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.floor) === floor);
  });
  renderOverlay();
  renderMarkers();
  drawEdges();
  renderList();
  log(`floor: L${floor}`);
}

function fillCategorySelect() {
  const sel = document.getElementById('f-category');
  for (const c of CATEGORIES) {
    const o = document.createElement('option');
    o.value = c;
    o.textContent = c;
    sel.appendChild(o);
  }
  const zsel = document.getElementById('f-zone');
  for (const z of ZONES) {
    const o = document.createElement('option');
    o.value = z;
    o.textContent = z;
    zsel.appendChild(o);
  }
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

function download(filename, data) {
  const json = JSON.stringify(data, null, 2) + '\n';
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  log(`downloaded ${filename} (${state.places.length} places / ${state.nodes.length} nodes / ${state.edges.length} edges)`);
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function log(msg) {
  console.log(`[editor] ${msg}`);
}

document.getElementById('floor-group').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-floor]');
  if (b) setFloor(Number(b.dataset.floor));
});

document.getElementById('mode-group').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (b) setMode(b.dataset.mode);
});

document.getElementById('f-save').addEventListener('click', saveForm);
document.getElementById('f-cancel').addEventListener('click', () => {
  closeForm();
  log('form cancelled');
});
document.getElementById('f-delete').addEventListener('click', deleteSelected);
document.getElementById('export-places').addEventListener('click', () =>
  download('places.json', state.places),
);
document.getElementById('export-graph').addEventListener('click', () =>
  download('graph.json', { nodes: state.nodes, edges: state.edges }),
);

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === 'Escape') {
    state.connectFirst = null;
    closeForm();
    renderMarkers();
    log('esc: cancelled connect / form');
  } else if (e.key === '1') setFloor(0);
  else if (e.key === '2') setFloor(1);
  else if (e.key === '3') setFloor(2);
  else if (e.key.toLowerCase() === 'v') setMode('select');
  else if (e.key.toLowerCase() === 'a') setMode('add');
  else if (e.key.toLowerCase() === 'c') setMode('connect');
});

map.on('click', onMapClick);

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

fillCategorySelect();
renderOverlay();
renderMarkers();
drawEdges();
renderList();
log(
  `loaded ${state.places.length} places, ${state.nodes.length} nodes, ${state.edges.length} edges. ` +
    'Shortcuts: 1/2/3 floors · V select · A add place · C connect · Esc cancel.',
);

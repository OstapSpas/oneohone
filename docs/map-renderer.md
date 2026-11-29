# Front 2 geographic map interface

The canonical renderer and assets are in `backend/web/map/`. The backend mounts this directory at `/map/`, so the map is available at `http://localhost:8000/map/?airport=BUD`. Set `EXPO_PUBLIC_API_URL` to the backend origin reachable by the device; Expo uses `${EXPO_PUBLIC_API_URL}/map/?airport=<IATA>&embedded=1`. `EXPO_PUBLIC_MAP_URL` may override the map base URL. Expo web also accepts `?airport=<IATA>` on its map route; native can set `EXPO_PUBLIC_AIRPORT`. BUD is the default, not a fixed airport. The old `frontend/map` path is a symlink to the canonical directory, not another renderer.

For standalone development without the API, run `python3 -m http.server 8091 --directory backend/web/map` and open `http://localhost:8091/?airport=BUD`. An airport requires only `airports/<IATA>/config.json` with `center: [longitude, latitude]`, `zoom`, and `floors` (numeric levels or `{floor}` objects). `iata`, `name`, `default_floor`, `bearing`, and floor plan metadata are optional. `building.geojson`, `osm_pois.json`, `indoor.geojson`, `circulation.geojson`, and plan images are optional. Optional `circulation.json` supplies the mobile local walking graph; absent or empty corridor data makes routing unavailable, rather than generating a route. Existing BUD data is preserved. A missing configuration shows an error; no MAD data is supplied.

The renderer uses geographic OSM geometry and a contextual building envelope, not invented traced floor geometry. Some details in the tracked `DESIGN.md` describe an earlier pixel-traced plan, fixed gate stations, a fixed extrusion height, and corridor geometry; those details cannot be asserted for geographic OSM data and require design/data coordination. Archivo and Fragment Mono, neutral surfaces, graphite labels, navigation blue, transition glyphs, and off-floor dashed paths are retained where compatible.

## Coordinates and readiness

All public geographic positions use decimal WGS84 degrees, `{lat, lon, floor}`, with a numeric OSM level as `floor` (including negative values). MapLibre arrays use `[lon, lat]`. `null` in `setFloor` selects unknown-level features; unknown levels cannot establish a confirmed position. No floors or inter-floor connections are inferred. The existing mobile bridge uses `x = lon`, `y = lat`, and `-999` for unknown, retained for compatibility.

Wait for `{type: "ready", airport, floors}` before using `window.app`. The API is installed once the map and sources have loaded. Methods replace the corresponding map state; position/route changes do not create or update mobile navigation state automatically. When embedding the existing Expo map, external position or route state survives unrelated React updates. A subsequent explicit React change to position or route replaces that field; Front 1 must coordinate ownership for those changes.

## Methods

| Method | Payload and effect |
| --- | --- |
| `setCurrent(position)` | `{lat, lon, floor, confidence?: "high" \| "medium" \| "low"}`. Shows or updates the blue marker, uses a smaller halo for high than medium confidence, and switches to a changed confirmed floor. Low or absent confidence uses a neutral intermediate halo; these are visual indicators, not measured accuracy radii. `null` clears. |
| `setCoordinateReference(config)` | Installs the matching airport configuration returned by `GET /api/airport/{iata}/config` as the explicitly selected `airport_plan_pixels` reference. The IATA, numeric floor, rectangular geographic corners and `size_px` must be valid. Returns `true` on success; malformed or mismatched references return `false` without replacing the prior reference. |
| `clearCurrent()` | Removes the position marker and position-based progress. |
| `setRoute(route)` | `{path: [{lat, lon, floor}, ...], destination_type?: "exit", destination?: {category: "exit"}, distance_m?, minutes?, steps?}`; `null` clears. Draws the geographic path, destination, and level-specific segments; an explicitly identified exit route is dashed blue. A one-point route displays the destination; two or more points draw a line. Actual geographic airport route responses may be passed directly, including `inferred_edges_used`. The existing mobile bridge still accepts `x = lon` and `y = lat`; external callers using bare `x`/`y` must explicitly specify `{coordinateSystem: "geographic_xy"}`. |
| `clearRoute()` | Clears the route, destination marker, and completed-route history. |
| `setCandidates(candidates)` | Replaces candidates with `[{node_id, lat, lon, floor}, ...]` or the airport nodes response `{nodes: [{id, lat, lon, floor}, ...]}` (node `id` becomes `node_id`). The current localization response does not contain candidates. Numbered markers appear only on their actual floor; tapping emits `selectCandidate`. |
| `clearCandidates()` | Removes all candidate markers; equivalent to `setCandidates([])`. Selection is reported to the host, which decides whether to clear candidates or confirm a position. |
| `setExits(exits)` | Replaces exit markers with `[{id?, node_id?, name?, lat, lon, floor}, ...]` or the airport places response `{places: [...]}` filtered to `category: "exit"`. Coordinates and floors must be supplied; no exits are inferred. |
| `clearExits()` | Removes exit markers; equivalent to `setExits([])`. |
| `setFloor(floor, silent?)` | Displays a known numeric level, or `null` for unknown. Sends `floor` unless `silent` is true. Manual selection remains available. |
| `setPlaces(places, highlights?)` | Replaces displayed POIs with geographic records containing `{id, name, category, lat, lon, floor}` or the backend airport places response `{airport, count, places}`; optionally dims IDs not in the highlight array. Reload the map to restore bundled POIs. |
| `focus(lon, lat, zoom?)` | Smoothly centers the camera on a geographic point. |
| `set3D(on)` | Smoothly sets map pitch to the 2.5D or flat view. |
| `debug()` | Returns airport, displayed floor, available floors, route distance if provided, and candidate/exit counts. |

Completed segments are gray and remaining segments blue. Progress is a nearest-segment projection of the latest confirmed position onto same-floor route geometry, limited to positions within 50 m of a segment. It is an estimate of position along the supplied route, not evidence of movement or indoor tracking. During active mobile navigation, completed portions of the prior route are retained when a confirmed recalibration causes a route recalculation to the same destination. A floor boundary is never joined by an invented line. The selected level is solid, other supplied same-floor segments are dashed, and a transition glyph and continuation message identify the supplied level change. A specific lift, stair or escalator glyph is used only when the route steps identify it for that transition; otherwise a generic level-change glyph is shown. A changed route briefly fades in unless reduced motion is requested. A backend route with `inferred_edges_used > 0` displays an inferred-links warning (or the floor-continuation message when applicable).

## Messages and integration

For a native WebView, call methods using `injectJavaScript` after `ready`. For a web iframe, post `{budmapCall: {fn, args}}` to the map window. **Candidate selection is sent exactly once as the JSON string `{"type":"selectCandidate","node_id":"..."}`**, on both the native WebView and iframe channels. Other events retain the existing native JSON envelope and the iframe's legacy envelope/object formats; consume one format. The existing Expo bridge forwards candidate selection to an optional `onSelectCandidate(nodeId)` callback, or emits the browser `budmap:selectCandidate` custom event; native integrations without a callback receive a warning. The iframe uses `postMessage` with `'*'` as the existing bridge does; an embedding host should validate `event.source` and origin.

```js
// iframe, after receiving ready
frame.contentWindow.postMessage({budmapCall: {fn: 'setCurrent', args: [
  {lat: 47.4335, lon: 19.2617, floor: 1, confidence: 'high'}
]}}, mapOrigin);
frame.contentWindow.postMessage({budmapCall: {fn: 'setCandidates', args: [[
  {node_id: 'node-from-localization', lat: 47.4335, lon: 19.2617, floor: 1}
]]}}, mapOrigin);
window.addEventListener('message', event => {
  if (event.source !== frame.contentWindow || event.origin !== mapOrigin) return;
  const message = typeof event.data === 'string' ? JSON.parse(event.data) : event.data?.budmap;
  if (message?.type === 'selectCandidate') console.log(message.node_id);
});
// React Native WebView after ready:
webView.injectJavaScript(`window.app.clearCandidates(); true;`);
```

Events: `ready {airport, floors}`, `selectCandidate {node_id}`, `selectExit {id}`, `floor {floor}`, `selectPlace {placeId, id}`, `tapMap {lat, lon, x, y, floor}`, and `clearCurrent`. In embedded mode empty-map taps use the existing 300 ms gesture discrimination; POI and candidate taps do not set a location. The host controls how to handle selection, position clearing, and confirmation. Standalone POI clicks retain the existing info popup.

## Verified backend contracts and coordinate systems

The following describes `origin/main` at `d22117ae59bc84f74d152436c6df5940e49d6271` (fetched for this work; not merged). The branch backend serves the map and its existing endpoints; the airport graph endpoints described below are on `origin/main` and have not been merged into this branch.

- `GET /api/airport/{iata}/route?src=<node-or-place-id>&dst=<node-or-place-id>&accessible=false` returns `{airport, from_node, to_node, path: [{node_id, lat, lon, x, y, floor}], distance_m, minutes, steps, accessible, crosses_floors, inferred_edges_used}`. `lat`/`lon` are authoritative and take precedence over `x`/`y`. The graph contains inferred bridges, and `inferred_edges_used` identifies how many were used. A route with the same start and end may contain a single point.
- `GET /api/airport/{iata}/places` returns `{airport, count, places}`; records include `id`, `osm_id`, `node_id`, `category`, `lat`, `lon`, `x`, `y`, `floor`, and `floor_source`. `GET /api/airport/{iata}/nodes` returns `{count, nodes}` with node `id`, `lat`, `lon`, `x`, `y`, and `floor`; `/node/{id}` resolves an airport node, airport place ID, or supported gate alias. Pass the places envelope directly to `setPlaces` or `setExits`, and node records to `setCandidates` when the host has independently selected actual candidates.
- `POST /api/locate` accepts multipart `file` and returns `{node_id: string|null, place_id: string|null, read_text, confidence: "high"|"medium"|"low", lat: number|null, lon: number|null, floor: integer|null}`. It does **not** return a candidates array. Pass a result with coordinates directly to `setCurrent`; an incomplete result is rejected, preserves the existing position, and shows an error. The host must confirm medium-confidence results and use manual localization when coordinates are absent. Some returned IDs belong to the older graph: `/api/airport/{iata}/node/{id}` only resolves airport graph IDs, its place IDs, and certain gate aliases. An arbitrary legacy landmark ID is not guaranteed to resolve.
- `GET /api/route?from=&to=&accessible=` returns `{from_node, to_node, path: [{x, y, floor, lat?, lon?}], distance_m, minutes, steps, accessible}` from the older hand-placed 1600×1100 schematic. Its pixel origin is top left, x right and y down. Its declared 0.35 m/pixel is not calibrated to the geographic plan: the team's `docs/map.md` reports an approximately 80 px average affine-fit error against seven gate anchors and a variable measured scale. Some points have `lat: null` and `lon: null`. Such a route is rejected and an error displayed rather than drawing a misleading route. A fully geographic legacy response can be passed as-is.
- Airport places explicitly marked with `floor_source: "nearest-node"` or `"default"` remain in the unknown-level group; such records are not used as exits until their floor is confirmed. The geographic BUD package has levels `0`, `1`, and `2`, but assigns `-1` to **outdoor paths without an OSM level**. It is not evidence of a basement floor. The approved OSM renderer keeps unknown levels separate and does not automatically add the backend's synthetic outdoor `-1` to its floor selector. Its BUD metadata reports 35 POI levels inferred from nearby nodes, 29 inferred bridges (15 accessible), and zone enforcement disabled. Neither floor nor bridge inference is verified indoor geometry.
- The geographic BUD places response currently has no `category: "exit"` objects. The legacy `arrival_exit` is at schematic pixel `(800, 1020)` on floor 0 and has no geographic coordinates. No exit location is invented. The current backend also has no candidates response or exit-route discriminator. Agree those contracts with the backend team; the renderer's `destination_type: "exit"` remains a frontend convention.

### Airport-graph pixel conversion

The airport graph builder first projects WGS84 latitude/longitude to local meters, fits a north-up rectangular image extent, then records plan pixel `x` right and `y` down. Its `config.floors[].corners` are geographic `[lon, lat]` in top-left, top-right, bottom-right, bottom-left order; `size_px` is `[width, height]`. With the matching configuration loaded, interpolation is:

```text
lon = west + (x / width) * (east - west)
lat = north + (y / height) * (south - north)
```

The reference is **not** the approved raster plan bundled with this frontend and must be supplied from the matching backend package. In particular, `meta.projection.origin` is the local-meter center used by the builder, not the top-left image origin; by itself it lacks the fitted bounds and is insufficient to invert pixels. References are stored separately by numeric floor; missing floor references and pixels outside the image are rejected. Do not use this conversion for `/api/route` schematic pixels or other unrelated plans, even if their x/y values look plausible.

Validation against the current backend's actual nodes and POIs gave **332 in-bounds points across levels 0–2**, mean discrepancy **0.078 m**, maximum **0.159 m**, relative to their supplied `lat`/`lon`. The backend uses the same rectangular bounds for those levels. These values measure agreement with the backend data, not surveying accuracy, and include its rounded corners, image dimensions and pixel coordinates. Prefer the original `lat`/`lon` whenever present.

```js
const base = 'http://localhost:8000'; // use the backend reachable by the device
const get = async path => {
  const response = await fetch(base + path);
  if (!response.ok) throw new Error(`Backend ${response.status}`);
  return response.json();
};
const config = await get('/api/airport/BUD/config');
window.app.setCoordinateReference(config);
window.app.setPlaces(await get('/api/airport/BUD/places'));
window.app.setRoute(await get('/api/airport/BUD/route?src=n0095&dst=n0096'));
// Only for x/y known to originate in this exact airport-graph plan:
window.app.setCurrent({x: 624.3, y: 932.7, floor: 1},
  {coordinateSystem: 'airport_plan_pixels'});
// The same optional argument is accepted by setRoute, setCandidates and
// setExits; for setPlaces it is the third argument, after highlights.
```

Any `lat`/`lon` in a payload takes precedence over pixel conversion. A payload explicitly containing null `lat`/`lon` is never treated as the existing mobile geographic `x`/`y` format. The established mobile bridge treats bare `x`/`y` as geographic longitude/latitude. External `window.app` callers must explicitly specify `{coordinateSystem: "geographic_xy"}` for that format, or `{coordinateSystem: "airport_plan_pixels"}` for the matching calibrated airport plan. Bare unqualified `x`/`y` is rejected to avoid confusing schematic pixels with geographic coordinates. Host applications must manage any failed conversion or unavailable coordinates; no pixels, floors or exit positions are guessed.

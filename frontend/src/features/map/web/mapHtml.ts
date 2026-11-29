/**
 * Assembles the complete offline HTML document for the Leaflet WebView:
 * fonts → leaflet css → map chrome css → plans data → leaflet js →
 * bridge → plan → markers → cord → main modules → bootstrap.
 * Everything is inlined; the WebView never touches the network.
 */
import { PLAN_L0 } from "../../../data/map/plan-l0";
import { PLAN_L1 } from "../../../data/map/plan-l1";
import { PLAN_L2 } from "../../../data/map/plan-l2";
import { PLAN_LABELS } from "../../../data/map/plan-labels";
import type { MapToWebMessage } from "./bridge";
import { LEAFLET_CSS, LEAFLET_JS } from "./leaflet-dist";
import { BRIDGE_JS } from "./leaflet/bridge.js";
import { COORDS_JS } from "./leaflet/coords.js";
import { CORD_JS } from "./leaflet/cord.js";
import { MAIN_JS } from "./leaflet/main.js";
import { MARKERS_JS } from "./leaflet/markers.js";
import { PLAN_JS } from "./leaflet/plan.js";
import { MAP_CSS } from "./mapCss";
import { WEBFONT_CSS } from "./webfonts";

const PLANS = [PLAN_L0, PLAN_L1, PLAN_L2];

export function buildMapHtml(initialMessages: MapToWebMessage[] = []): string {
  const bootstrap = `<script>window.__BUDMAP_BOOTSTRAP = ${JSON.stringify(initialMessages)};</script>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>${WEBFONT_CSS}</style>
<style>${LEAFLET_CSS}</style>
<style>${MAP_CSS}</style>
</head>
<body>
<div id="map"></div>
${bootstrap}
<script>
// Web fallback: when this document runs in a same-origin iframe (browser
// preview), bridge posts to the parent. On native the injected
// ReactNativeWebView already exists and this is a no-op.
if (!window.ReactNativeWebView && window.parent !== window) {
  window.ReactNativeWebView = {
    postMessage: function (s) { window.parent.postMessage(s, '*'); },
  };
}
</script>
<script>${LEAFLET_JS}</script>
<script>${BRIDGE_JS}</script>
<script>${COORDS_JS}</script>
<script>${PLAN_JS}</script>
<script>window.__BUDMAP_PLANS = ${JSON.stringify(PLANS)};</script>
<script>window.__BUDMAP_PLAN_LABELS = ${JSON.stringify(PLAN_LABELS)};</script>
<script>${MARKERS_JS}</script>
<script>${CORD_JS}</script>
<script>${MAIN_JS}</script>
<script>
// apply the initial RN state synchronously before first paint
window.__budmapPlans(window.__BUDMAP_PLANS);
window.__budmapPlanLabels(window.__BUDMAP_PLAN_LABELS);
(window.__BUDMAP_BOOTSTRAP || []).forEach(window.__budmapDispatch);
window.__budmapReady();
</script>
</body>
</html>`;
}

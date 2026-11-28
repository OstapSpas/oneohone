/**
 * WebView-side bridge module (runs inside the Leaflet page).
 * Receives MapToWebMessage from RN, emits WebToMapMessage to RN.
 */
export const BRIDGE_JS = `
(function () {
  'use strict';
  var handlers = {};

  function postToRN(msg) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ __budmap: true, msg: msg }));
    }
  }

  function dispatch(msg) {
    var list = handlers[msg.type];
    if (!list) return;
    for (var i = 0; i < list.length; i++) list[i](msg);
  }

  // multiple modules may listen to the same message type (e.g. setFloor)
  window.__budmapOn = function (type, handler) {
    (handlers[type] = handlers[type] || []).push(handler);
  };
  window.__budmapPost = postToRN;
  window.__budmapDispatch = dispatch;

  // Messages arrive from RN via webview.postMessage (handled by injected listener).
  document.addEventListener('message', function (e) { receive(e.data); });
  window.addEventListener('message', function (e) { receive(e.data); });
  var pending = [];
  var ready = false;
  function receive(raw) {
    try {
      var env = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!env || env.__budmap !== true) return;
      if (!ready) { pending.push(env.msg); return; }
      dispatch(env.msg);
    } catch (err) { /* ignore malformed frames */ }
  }
  window.__budmapReady = function () {
    ready = true;
    pending.splice(0).forEach(dispatch);
  };
})();
`;

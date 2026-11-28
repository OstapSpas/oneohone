/**
 * <AirportMap /> — web implementation (react-native-web / react-dom).
 * Renders the same offline Leaflet document in a same-origin iframe; the
 * document's ReactNativeWebView shim (see mapHtml.ts) bridges outgoing
 * messages via window.postMessage. Incoming messages are queued until the
 * iframe has loaded.
 */
import { memo, useCallback, useEffect, useRef } from "react";
import { View } from "react-native";
import { useMapBridge } from "./useMapBridge";
import type { AirportMapProps } from "./mapProps";

function AirportMapInner(props: AirportMapProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const readyRef = useRef(false);
  const queueRef = useRef<string[]>([]);

  const { html, handleData } = useMapBridge(props, (payload) => {
    if (readyRef.current && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(payload, "*");
    } else {
      queueRef.current.push(payload);
    }
  });

  // map → RN intents (same envelope as the native onMessage path)
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (typeof e.data === "string") handleData(e.data);
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [handleData]);

  const onLoad = useCallback(() => {
    readyRef.current = true;
    const queued = queueRef.current;
    queueRef.current = [];
    for (const payload of queued) {
      iframeRef.current?.contentWindow?.postMessage(payload, "*");
    }
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: "#F1F0ED" }}>
      <iframe
        ref={iframeRef}
        srcDoc={html}
        onLoad={onLoad}
        title="Airport map"
        style={{
          border: "none",
          width: "100%",
          height: "100%",
          backgroundColor: "transparent",
          display: "block",
        }}
      />
    </View>
  );
}

export const AirportMap = memo(AirportMapInner);

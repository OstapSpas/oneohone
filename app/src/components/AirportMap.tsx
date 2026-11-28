/**
 * AirportMap — 2.5D карта аеропорту всередині WebView (map-2.5d.md §B2).
 *
 * Сторінку карти віддає бекенд: `GET /map/?airport=BUD` (backend/web/map/index.html).
 * Керування — виклики `window.app.*` усередині WebView, події — через postMessage.
 */
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { WebView as RNWebView } from "react-native-webview";
import type { WebViewMessageEvent } from "react-native-webview";

import type { Place, Route } from "@/types";

/**
 * `WebViewProps` у react-native-webview v14 — перетин IOS ∩ Android ∩ Windows,
 * який TS звужує до `never`. Описуємо лише те, що реально використовуємо.
 */
interface WebViewHandle {
  injectJavaScript: (script: string) => void;
}

interface MapWebViewProps {
  ref?: React.Ref<WebViewHandle>;
  source: { uri: string; headers?: Record<string, string> };
  originWhitelist?: string[];
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
  style?: StyleProp<ViewStyle>;
  onMessage?: (event: WebViewMessageEvent) => void;
}

const WebView = RNWebView as unknown as React.ComponentType<MapWebViewProps>;

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000";

/** ngrok free інакше віддає HTML-заглушку замість карти. */
const NGROK_HEADERS = { "ngrok-skip-browser-warning": "1" };

export interface MapPosition {
  lat: number;
  lon: number;
}

interface AirportMapProps {
  airport?: string;
  places?: Place[];
  route?: Route | null;
  /** «ви тут» — маркер із пульсацією */
  current?: MapPosition | null;
  highlightIds?: string[];
  focusPlaceId?: string;
  is3D?: boolean;
  onSelectPlace?: (place: Place) => void;
  onTapMap?: (pos: MapPosition & { floor: number }) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
}

interface MapMessage {
  type?: string;
  id?: string;
  lat?: number;
  lon?: number;
  floor?: number;
  message?: string;
}

export function AirportMap({
  airport = "BUD",
  places,
  route,
  current,
  highlightIds = [],
  focusPlaceId,
  is3D = true,
  onSelectPlace,
  onTapMap,
  onReady,
  onError,
}: AirportMapProps) {
  const webviewRef = useRef<WebViewHandle>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  // window.app.fn(...args) усередині WebView
  const call = (fn: string, ...args: unknown[]) => {
    webviewRef.current?.injectJavaScript(
      `window.app && window.app.${fn}(...${JSON.stringify(args)}); true;`,
    );
  };

  useEffect(() => {
    if (ready && places) {
      call("setPlaces", places, highlightIds);
    }
  }, [ready, places, highlightIds]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    if (route) {
      call("setRoute", route);
    } else {
      call("clearRoute");
    }
  }, [ready, route]);

  useEffect(() => {
    if (ready && current) {
      call("setCurrent", current);
    }
  }, [ready, current]);

  useEffect(() => {
    if (ready) {
      call("set3D", is3D);
    }
  }, [ready, is3D]);

  useEffect(() => {
    const target = places?.find((place) => place.id === focusPlaceId);
    if (ready && target && target.lat != null && target.lon != null) {
      call("focus", target.lon, target.lat);
    }
  }, [ready, focusPlaceId, places]);

  const handleMessage = (raw: string) => {
    let message: MapMessage;
    try {
      message = JSON.parse(raw) as MapMessage;
    } catch {
      return;
    }

    if (message.type === "ready") {
      setReady(true);
      setFailed(null);
      onReady?.();
    } else if (message.type === "selectPlace" && message.id) {
      const place = places?.find((item) => item.id === message.id);
      if (place) {
        onSelectPlace?.(place);
      }
    } else if (
      message.type === "tapMap" &&
      message.lat != null &&
      message.lon != null &&
      message.floor != null
    ) {
      onTapMap?.({ lat: message.lat, lon: message.lon, floor: message.floor });
    } else if (message.type === "error") {
      setFailed(message.message ?? "unknown");
      onError?.(message.message ?? "unknown");
    }
  };

  return (
    <View style={styles.container}>
      <WebView
        ref={webviewRef}
        source={{ uri: `${API_URL}/map/?airport=${airport}`, headers: NGROK_HEADERS }}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        style={styles.webview}
        onMessage={(event: WebViewMessageEvent) => handleMessage(event.nativeEvent.data)}
      />

      {!ready && !failed ? (
        <View style={styles.overlay}>
          <ActivityIndicator />
          <Text style={styles.overlayText}>Завантаження карти…</Text>
        </View>
      ) : null}

      {failed ? (
        <View style={styles.overlay}>
          <Text style={styles.overlayText}>Карта недоступна</Text>
          <Text style={styles.overlayDetail}>{failed}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#eef2f7" },
  webview: { flex: 1, backgroundColor: "transparent" },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#eef2f7",
  },
  overlayText: { fontSize: 15, fontWeight: "600", color: "#0f172a" },
  overlayDetail: { fontSize: 12, color: "#64748b", paddingHorizontal: 24, textAlign: "center" },
});

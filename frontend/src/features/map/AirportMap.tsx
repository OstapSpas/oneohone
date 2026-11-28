/**
 * <AirportMap /> — native implementation (react-native-webview).
 * The web implementation lives in AirportMap.web.tsx (Metro platform
 * extension); both share useMapBridge and the same offline Leaflet document.
 */
import { memo, useCallback, useRef } from "react";
import { View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useMapBridge } from "./useMapBridge";
import type { AirportMapProps } from "./mapProps";

function AirportMapInner(props: AirportMapProps) {
  // P = any: the class's default generic (undefined) collapses props to never
  // under a typed ref; any keeps the ref type-safe for our own calls.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const webviewRef = useRef<WebView<any>>(null);

  const { html, handleData } = useMapBridge(props, (payload) => {
    webviewRef.current?.postMessage(payload);
  });

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => handleData(e.nativeEvent.data),
    [handleData],
  );

  return (
    <View className="flex-1 bg-paper">
      <WebView
        ref={webviewRef}
        source={{ html }}
        originWhitelist={["*"]}
        onMessage={onMessage}
        // the plan underlay is transparent; paper shows through from RN
        style={{ backgroundColor: "transparent" }}
        setSupportMultipleWindows={false}
        // no network access needed — everything is inlined
        cacheEnabled={false}
        allowsBackForwardNavigationGestures={false}
        scrollEnabled={false}
      />
    </View>
  );
}

export const AirportMap = memo(AirportMapInner);

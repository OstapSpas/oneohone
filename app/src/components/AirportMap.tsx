import { useRef, useState, type ComponentType, type Ref } from "react";
import { View } from "react-native";
import { WebView as NativeWebView, type WebViewMessageEvent } from "react-native-webview";

import { airportMapUrl } from "@/api";
import { MapStatus } from "@/components/MapStatus";
import { handleMapMessage, parseMapMessage, useMapCommands, type AirportMapProps, type MapCommand } from "@/mapBridge";

interface WebViewHandle {
  injectJavaScript: (script: string) => void;
}

interface MapWebViewProps {
  ref?: Ref<WebViewHandle>;
  source: { uri: string; headers?: Record<string, string> };
  originWhitelist?: string[];
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
  className?: string;
  onMessage?: (event: WebViewMessageEvent) => void;
  onError?: () => void;
}

const WebView = NativeWebView as unknown as ComponentType<MapWebViewProps>;

const NGROK_HEADERS = { "ngrok-skip-browser-warning": "1" };

export function AirportMap(props: AirportMapProps) {
  const webViewRef = useRef<WebViewHandle>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  function send(command: MapCommand) {
    const args = JSON.stringify(command.args);
    webViewRef.current?.injectJavaScript(`window.app && window.app.${command.fn}(...${args}); true;`);
  }

  useMapCommands(ready, props, send);

  function handleError(message: string) {
    setFailed(true);
    props.onError(message);
  }

  return (
    <View className="flex-1">
      <WebView
        ref={webViewRef}
        source={{ uri: airportMapUrl(props.airport), headers: NGROK_HEADERS }}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        className="flex-1"
        onError={() => handleError("page did not load")}
        onMessage={(event) =>
          handleMapMessage(parseMapMessage(event.nativeEvent.data), { ...props, onError: handleError }, () => setReady(true))
        }
      />
      {ready ? null : <MapStatus failed={failed} />}
    </View>
  );
}

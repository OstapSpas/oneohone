import { memo, useCallback, useRef } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useMapBridge } from './useMapBridge';
import { mapUrl } from './mapUrl';
import type { AirportMapProps } from './mapProps';

function AirportMapInner(props: AirportMapProps) {
  const ref = useRef<WebView<any>>(null);
  const { handleData } = useMapBridge(props, payload => ref.current?.postMessage(payload));
  const onMessage = useCallback((e: WebViewMessageEvent) => handleData(e.nativeEvent.data), [handleData]);
  return <View style={{flex:1,backgroundColor:'#F1F0ED'}}><WebView ref={ref} source={{uri:mapUrl()}} onMessage={onMessage} javaScriptEnabled domStorageEnabled scrollEnabled={false} setSupportMultipleWindows={false} /></View>;
}
export const AirportMap = memo(AirportMapInner);

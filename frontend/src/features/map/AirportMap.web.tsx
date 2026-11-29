import { memo, useCallback, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useMapBridge } from './useMapBridge';
import { mapUrl } from './mapUrl';
import type { AirportMapProps } from './mapProps';

function AirportMapInner(props: AirportMapProps) {
  const iframe = useRef<HTMLIFrameElement | null>(null);
  const { handleData } = useMapBridge(props, payload => iframe.current?.contentWindow?.postMessage(payload, '*'));
  useEffect(() => {
    const handler = (e: MessageEvent) => { if (e.source === iframe.current?.contentWindow && typeof e.data === 'string') handleData(e.data); };
    window.addEventListener('message', handler); return () => window.removeEventListener('message', handler);
  }, [handleData]);
  return <View style={{ flex: 1, backgroundColor: '#F1F0ED' }}><iframe ref={iframe} src={mapUrl()} title="Airport map" style={{border:'none',width:'100%',height:'100%',display:'block'}} /></View>;
}
export const AirportMap = memo(AirportMapInner);

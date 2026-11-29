import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { airportMapUrl } from "@/api";
import { MapStatus } from "@/components/MapStatus";
import { handleMapMessage, useMapCommands, type AirportMapProps, type MapCommand, type MapMessage } from "@/mapBridge";
import { useT } from "@/i18n/useT";

interface FrameData {
  budmap?: MapMessage;
}

const FRAME_STYLE = { border: "none", width: "100%", height: "100%" };

export function AirportMap(props: AirportMapProps) {
  const t = useT();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    function handleError(message: string) {
      setFailed(true);
      props.onError(message);
    }

    function handleFrameMessage(event: MessageEvent<FrameData | null>) {
      if (event.source !== frameRef.current?.contentWindow) {
        return;
      }
      const message = event.data?.budmap ?? null;
      handleMapMessage(message, { ...props, onError: handleError }, () => setReady(true));
    }

    window.addEventListener("message", handleFrameMessage);
    return () => window.removeEventListener("message", handleFrameMessage);
  }, [props]);

  function send(command: MapCommand) {
    frameRef.current?.contentWindow?.postMessage({ budmapCall: command }, "*");
  }

  useMapCommands(ready, props, send);

  return (
    <View className="flex-1">
      <iframe ref={frameRef} src={airportMapUrl(props.airport)} style={FRAME_STYLE} title={t("airportMap")} onError={() => setFailed(true)} />
      {ready ? null : <MapStatus failed={failed} />}
    </View>
  );
}

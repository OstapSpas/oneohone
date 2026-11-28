/**
 * useMapBridge — shared prop ⇄ map-document sync for both AirportMap
 * implementations (native WebView and web iframe). Builds the offline HTML
 * once with the initial state, then keeps the map in sync through the bridge
 * protocol using the platform-provided `post` transport.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import type {
  BridgeEnvelope,
  MapToWebMessage,
} from "./web/bridge";
import { buildMapHtml } from "./web/mapHtml";
import type { AirportMapProps } from "./mapProps";

function bootstrapMessages(p: AirportMapProps): MapToWebMessage[] {
  return [
    { type: "setFloor", floor: p.floor },
    { type: "setManualMode", enabled: p.manualMode },
    { type: "setPlaces", places: p.places },
    { type: "setRoute", route: p.route, transitionKinds: p.transitionKinds },
    { type: "setCurrent", current: p.current },
    { type: "setCurrentNode", nodeId: p.currentNodeId },
    { type: "setWalkedIndex", index: p.walkedIndex },
    ...(p.highlightIds.length
      ? [{ type: "highlight", ids: p.highlightIds } as const]
      : []),
    ...(p.selectedPlaceId
      ? [
          {
            type: "select",
            placeId: p.selectedPlaceId,
            dimOthers: p.dimOthers,
          } as const,
        ]
      : []),
  ];
}

export function useMapBridge(
  props: AirportMapProps,
  /** Platform transport: deliver one envelope string into the map document. */
  post: (payload: string) => void,
) {
  // Initial props are already inlined into the HTML bootstrap below. Keeping
  // that snapshot lets the first sync effect do nothing instead of queueing a
  // second full setPlaces/setRoute that rebuilt every marker and the cord
  // immediately after load.
  const lastProps = useRef(props);

  const html = useMemo(
    () => buildMapHtml(bootstrapMessages(lastProps.current)),
    // HTML is built once with the initial state; later changes go over the bridge
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // keep the latest transport without re-creating the effects
  const postRef = useRef(post);
  postRef.current = post;

  const send = useCallback((msgs: MapToWebMessage[]) => {
    for (const m of msgs) {
      const envelope: BridgeEnvelope = { __budmap: true, msg: m };
      postRef.current(JSON.stringify(envelope));
    }
  }, []);

  // prop → bridge sync — only send slices that actually changed. Sending the
  // full state on every RN render forced the map document to rebuild markers
  // and the route cord for updates that were already current.
  useEffect(() => {
    const prev = lastProps.current;
    lastProps.current = props;
    if (prev === props) return;

    const msgs: MapToWebMessage[] = [];
    if (prev.manualMode !== props.manualMode) {
      msgs.push({ type: "setManualMode", enabled: props.manualMode });
    }
    if (prev.floor !== props.floor) {
      msgs.push({ type: "setFloor", floor: props.floor });
    }
    if (prev.places !== props.places) {
      msgs.push({ type: "setPlaces", places: props.places });
    }
    if (
      prev.route !== props.route ||
      prev.transitionKinds !== props.transitionKinds
    ) {
      msgs.push({
        type: "setRoute",
        route: props.route,
        transitionKinds: props.transitionKinds,
      });
    }
    if (prev.current !== props.current) {
      msgs.push({ type: "setCurrent", current: props.current });
    }
    if (prev.currentNodeId !== props.currentNodeId) {
      msgs.push({ type: "setCurrentNode", nodeId: props.currentNodeId });
    }
    if (prev.walkedIndex !== props.walkedIndex) {
      msgs.push({ type: "setWalkedIndex", index: props.walkedIndex });
    }
    if (prev.highlightIds !== props.highlightIds) {
      msgs.push({ type: "highlight", ids: props.highlightIds });
    }
    if (
      prev.selectedPlaceId !== props.selectedPlaceId ||
      prev.dimOthers !== props.dimOthers
    ) {
      msgs.push({
        type: "select",
        placeId: props.selectedPlaceId,
        dimOthers: props.dimOthers,
      });
    }
    if (props.focusPlaceId && prev.focusPlaceId !== props.focusPlaceId) {
      msgs.push({ type: "focus", placeId: props.focusPlaceId });
    }
    if (msgs.length > 0) send(msgs);
  });

  const handleData = useCallback(
    (raw: string) => {
      try {
        const env = JSON.parse(raw);
        if (env?.__budmap !== true) return;
        if (env.msg.type === "selectPlace") props.onSelectPlace(env.msg.placeId);
        else if (env.msg.type === "tapMap") props.onLongPressMap(env.msg);
      } catch {
        // ignore malformed frames
      }
    },
    [props.onSelectPlace, props.onLongPressMap],
  );

  return { html, send, handleData };
}

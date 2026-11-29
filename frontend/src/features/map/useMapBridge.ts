import { useCallback, useEffect, useRef } from 'react';
import type { AirportMapProps } from './mapProps';

export function useMapBridge(props: AirportMapProps, post: (payload: string) => void) {
  const latest = useRef(props); latest.current = props;
  const transport = useRef(post); transport.current = post;
  const sync = useCallback(() => {
    const p = latest.current;
    transport.current(JSON.stringify({ __budmap: true, msg: { type: 'setState', floor: p.floor, current: p.current, route: p.route, manualMode: p.manualMode, navigating: p.navigating, filterCategory: p.filterCategory, selectedPlace: p.places.find(place => place.id === p.selectedPlaceId) ?? null } }));
  }, []);
  useEffect(() => { sync(); }, [props.floor, props.current, props.route, props.manualMode, props.navigating, props.filterCategory, props.selectedPlaceId, props.places, sync]);
  const handleData = useCallback((raw: string) => {
    try {
      const env = JSON.parse(raw);
      if (env?.type === 'selectCandidate') {
        if (latest.current.onSelectCandidate) latest.current.onSelectCandidate(env.node_id);
        else if (typeof document !== 'undefined' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('budmap:selectCandidate', { detail: env }));
        else console.warn('No candidate selection handler registered', env.node_id);
        return;
      }
      if (!env?.__budmap) return;
      if (env.msg.type === 'ready') sync();
      else if (env.msg.type === 'selectPlace') latest.current.onSelectPlace(env.msg.placeId);
      else if (env.msg.type === 'tapMap') latest.current.onLongPressMap(env.msg);
      else if (env.msg.type === 'clearCurrent') latest.current.onClearCurrent();
    } catch { /* ignore unrelated messages */ }
  }, [sync]);
  return { handleData };
}

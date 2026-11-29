import { useEffect } from "react";

import { useStore } from "@/store";

const CHECK_EVERY_MS = 60000;

export function useArrivalCheck(active: boolean) {
  const detectAirport = useStore((state) => state.detectAirport);

  useEffect(() => {
    if (!active) {
      return;
    }
    const timer = setInterval(detectAirport, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [active, detectAirport]);
}

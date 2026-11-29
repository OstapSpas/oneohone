import { useEffect } from "react";
import { AppState } from "react-native";

import { useStore } from "@/store";

const DETECT_EVERY_MS = 5 * 60000;

export function useAirportDetection() {
  const detectAirport = useStore((state) => state.detectAirport);

  useEffect(() => {
    detectAirport();
    const timer = setInterval(detectAirport, DETECT_EVERY_MS);
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "active") {
        detectAirport();
      }
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [detectAirport]);
}

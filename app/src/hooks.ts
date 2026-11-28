import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useStore } from "@/store";

export function useTopPadding(extraSpace: number): number {
  const insets = useSafeAreaInsets();
  const mode = useStore((state) => state.mode);
  if (mode === "disruption") {
    return extraSpace;
  }
  return insets.top + extraSpace;
}

import { useEffect, useState } from "react";

import { getTransit } from "@/api";
import { useStore } from "@/store";
import type { TransitResponse } from "@/types";

interface TransitState {
  transit: TransitResponse | null;
  loading: boolean;
}

export function useTransit(): TransitState {
  const position = useStore((state) => state.userPosition);
  const [transit, setTransit] = useState<TransitResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const lat = position ? position.lat : null;
  const lon = position ? position.lon : null;

  useEffect(() => {
    if (lat === null || lon === null) {
      setTransit(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    getTransit(lat, lon)
      .then(setTransit)
      .catch(() => setTransit(null))
      .finally(() => setLoading(false));
  }, [lat, lon]);

  return { transit, loading };
}

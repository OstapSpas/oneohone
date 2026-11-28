/**
 * App config. One flag drives the local/backend split (assignment contract):
 * USE_LOCAL_DATA=true (default) → bundled JSON + local Dijkstra, no network.
 * Set EXPO_PUBLIC_USE_LOCAL_DATA=0 and EXPO_PUBLIC_API_URL to hit the backend.
 */
export const USE_LOCAL_DATA = process.env.EXPO_PUBLIC_USE_LOCAL_DATA !== "0";

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000";

/** Plan-frame pixels per meter — pier A ≈ 480 px ≈ 96 m. */
export const M_PER_PX = 0.2;

/** Average indoor walking speed used for minute estimates. */
export const M_PER_MIN = 80;

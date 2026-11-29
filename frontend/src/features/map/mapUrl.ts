import { API_URL } from "../../config";

/** Airport selected by the host URL, or by the native app configuration. */
export function airportCode(): string {
  const query = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("airport") : null;
  const code = (query || process.env.EXPO_PUBLIC_AIRPORT || "BUD").toUpperCase();
  return /^[A-Z0-9]{3,4}$/.test(code) ? code : "BUD";
}

export function mapBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_MAP_URL || `${API_URL.replace(/\/$/, "")}/map/`).replace(/\/?$/, "/");
}

export function mapUrl(): string {
  return `${mapBaseUrl()}?airport=${encodeURIComponent(airportCode())}&embedded=1`;
}

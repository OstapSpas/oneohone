/**
 * Thin backend client (README §API). Every call throws on failure — callers
 * fall back to local data via src/data/source.ts.
 */
import { API_URL } from "../config";
import type { LocateResponse, Place, Route } from "../types";
import { Platform } from "react-native";

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

export function getPlaces(category?: string, zone?: string): Promise<Place[]> {
  const qs = new URLSearchParams();
  if (category) qs.set("category", category);
  if (zone) qs.set("zone", zone);
  const q = qs.toString();
  return getJSON<Place[]>(`/api/places${q ? `?${q}` : ""}`);
}

export function getRoute(
  from: string,
  to: string,
  accessible?: boolean,
): Promise<Route> {
  const qs = new URLSearchParams({ from, to });
  if (accessible) qs.set("accessible", "1");
  return getJSON<Route>(`/api/route?${qs.toString()}`);
}

export async function locate(file: {
  uri: string;
  name: string;
  type: string;
}): Promise<LocateResponse> {
  const form = new FormData();
  // React Native FormData accepts { uri, name, type } file parts.
  if (Platform.OS === "web") form.append("file", await (await fetch(file.uri)).blob(), file.name);
  else form.append("file", file as unknown as Blob, file.name);
  const res = await fetch(`${API_URL}/api/locate`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(`POST /api/locate → ${res.status}`);
  return res.json() as Promise<LocateResponse>;
}

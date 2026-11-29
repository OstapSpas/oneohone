"""Hotels near an airport that has an OpenStreetMap package (BUD keeps its curated hotels.json)."""
from __future__ import annotations

from app.services import airport_graph as ag
from app.services.geo import haversine_km


def hotels_near(iata: str) -> list[dict]:
    """Hotels (category 'hotel') from the airport's map package, nearest first."""
    iata = iata.upper()
    if not ag.package_available(iata):
        return []
    lon0, lat0 = ag.config(iata)["center"]
    out = []
    for p in ag.places(iata):
        if p.get("category") == "hotel" and p.get("name") and p.get("lat") is not None:
            out.append({"name": p["name"], "lat": p["lat"], "lon": p["lon"],
                        "distance_km": round(haversine_km(lat0, lon0, p["lat"], p["lon"]), 2),
                        "url": p.get("website"), "address": None})
    return sorted(out, key=lambda h: h["distance_km"])

"""Which airport is the passenger at? — from the phone's geolocation.

GPS is good enough outdoors and to tell airports apart (they are kilometres apart), just not
for indoor positions. The app calls /detect on start and when it moves; the answer picks the
map (BUD after check-in, MAD after landing) and the Flight tab mode (to the gate / to the exit).
"""
from __future__ import annotations

from fastapi import APIRouter, Query

from app.services import airport_graph as ag
from app.services import data
from app.services.geo import haversine_km

router = APIRouter(prefix="/api/airports", tags=["airports"])

# without a map package we only know the airport's reference point: be generous
DEFAULT_GEOFENCE_M = 3000


def _info(code: str) -> dict:
    a = data.airport(code) or {}
    has_map = ag.package_available(code)
    cfg = ag.config(code) if has_map else {}
    return {
        "iata": code,
        "name": cfg.get("name") or a.get("name") or code,
        "city": a.get("city"),
        "country": a.get("country"),
        "schengen": a.get("schengen"),
        "has_map": has_map,
        "timezone": cfg.get("timezone"),
        "geofence_radius_m": cfg.get("geofence_radius_m") or DEFAULT_GEOFENCE_M,
    }


def _reference_point(code: str) -> tuple[float, float] | None:
    if ag.package_available(code):
        lon, lat = ag.config(code)["center"]
        return lat, lon
    a = data.airport(code)
    return (a["lat"], a["lon"]) if a and "lat" in a else None


@router.get("/detect")
async def detect(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
) -> dict:
    """Nearest known airport + whether the passenger is at it (inside its geofence)."""
    best, best_km = None, float("inf")
    for code in data.airport_index():
        point = _reference_point(code)
        if point:
            km = haversine_km(lat, lon, point[0], point[1])
            if km < best_km:
                best, best_km = code, km
    if best is None:
        return {"airport": None, "at_airport": False, "distance_m": None}
    info = _info(best)
    distance_m = round(best_km * 1000)
    return {"airport": info, "at_airport": distance_m <= info["geofence_radius_m"], "distance_m": distance_m}


@router.get("")
async def airports_with_maps() -> dict:
    """Airports that have a map package (data/airports/{IATA})."""
    codes = sorted(c for c in data.airport_index() if ag.package_available(c))
    return {"airports": [_info(c) for c in codes]}

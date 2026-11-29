"""Which airport is the passenger at? — from the phone's geolocation.

GPS is good enough outdoors and to tell airports apart (they are kilometres apart), just not
for indoor positions. The app calls /detect on start and when it moves; the answer picks the
map (BUD after check-in, MAD after landing) and the Flight tab mode (to the gate / to the exit).
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app import config
from app.services import airport_builder
from app.services import airport_graph as ag
from app.services import data
from app.services.geo import haversine_km

router = APIRouter(prefix="/api/airports", tags=["airports"])

# without a map package we only know the airport's reference point: be generous
DEFAULT_GEOFENCE_M = 3000


def is_supported(code: str) -> bool:
    """Airports the app offers (SUPPORTED_AIRPORTS, default BUD); the rest are 'in development'."""
    allowed = config.SUPPORTED_AIRPORTS
    return allowed == "*" or code.upper() in {c.strip() for c in allowed.split(",") if c.strip()}


def _info(code: str) -> dict:
    a = data.airport(code) or {}
    package = ag.package_available(code)
    has_map = package and is_supported(code)
    cfg = ag.config(code) if has_map else {}
    return {
        "iata": code,
        "name": cfg.get("name") or a.get("name") or code,
        "city": a.get("city"),
        "country": a.get("country"),
        "schengen": a.get("schengen"),
        "has_map": has_map,
        "map_package": package,                        # built, even if not offered yet
        "status": "available" if has_map else "in_development",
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
    at_airport = distance_m <= info["geofence_radius_m"]
    # at an airport without a map: build its package in the background (~2 min), the app polls
    build = airport_builder.status(best)
    if at_airport and not info["map_package"] and is_supported(best) and config.AUTO_BUILD_AIRPORTS:
        build = airport_builder.request(best)
    return {"airport": info, "at_airport": at_airport, "distance_m": distance_m, "map_build": build}


@router.get("")
async def airports_with_maps() -> dict:
    """Airports that have a map package (data/airports/{IATA})."""
    codes = sorted(c for c in data.airport_index() if ag.package_available(c) and is_supported(c))
    return {"airports": [_info(c) for c in codes]}


@router.post("/{iata}/build", status_code=202)
async def build_map(iata: str, rebuild: bool = Query(False, description="Rebuild an existing package")) -> dict:
    """Build the airport's map package from OpenStreetMap in the background."""
    result = airport_builder.request(iata, rebuild=rebuild)
    if result["status"] == "unknown_airport":
        raise HTTPException(status_code=404, detail=f"Airport {iata.upper()} is not in airports.json")
    return result


@router.get("/{iata}/build")
async def build_status(iata: str) -> dict:
    """none | queued | running (step) | done | failed (message) | ready (package exists)."""
    return airport_builder.status(iata)

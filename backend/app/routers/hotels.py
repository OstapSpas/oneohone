"""GET /api/hotels — готелі біля аеропорту (статичний кеш Overpass)."""
from __future__ import annotations

from fastapi import APIRouter, Query

from app.models.schemas import Hotel
from app.services import data, geo

router = APIRouter(prefix="/api/hotels", tags=["hotels"])


@router.get("", response_model=list[Hotel])
async def list_hotels(
    max_km: float | None = Query(None, description="Обмежити радіус, км"),
    limit: int = Query(20, ge=1, le=100),
    airport: str = Query("BUD", description="IATA; не BUD -> готелі з OSM-пакета цього аеропорту"),
) -> list[Hotel]:
    if airport.upper() != "BUD":
        from app.services.hotels_near import hotels_near
        items = hotels_near(airport)
        if max_km is not None:
            items = [h for h in items if h["distance_km"] <= max_km]
        return [Hotel(**h) for h in items[:limit]]
    items = list(data.hotels())

    # якщо в кеші немає distance_km — рахуємо від BUD
    bud = data.airport("BUD") or {"lat": 47.4369, "lon": 19.2556}
    for h in items:
        if not h.get("distance_km"):
            h["distance_km"] = geo.haversine_km(bud["lat"], bud["lon"], h["lat"], h["lon"])

    if max_km is not None:
        items = [h for h in items if h["distance_km"] <= max_km]

    items.sort(key=lambda h: h["distance_km"])
    return [Hotel(**h) for h in items[:limit]]

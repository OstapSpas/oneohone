"""GET /api/transit — F9 (бонус): 100E Airport Express + таксі.

Розклад беруться з офіційного GTFS BKK (`data/gtfs_100e.json`, генерується
`python -m app.services.gtfs build`). Якщо файлу немає — деградуємо до
синтетичного інтервалу 20 хв, щоб демо не ламалось.
"""
from __future__ import annotations

from datetime import datetime, timedelta

from fastapi import APIRouter, Query

from app.models.schemas import TransitOption, TransitResponse, TransitStop
from app.services import geo, gtfs

router = APIRouter(prefix="/api/transit", tags=["transit"])

# реальні зупинки 100E
_STOPS = [
    {"name": "Budapest Airport, Terminál 2 (100E)", "lat": 47.4390, "lon": 19.2590},
    {"name": "Kálvin tér M (100E)", "lat": 47.4894, "lon": 19.0618},
    {"name": "Deák Ferenc tér M (100E)", "lat": 47.4979, "lon": 19.0402},
]


def _synthetic_departures(interval_min: int = 20, count: int = 3) -> list[str]:
    """Резервний варіант, якщо GTFS-файлу немає."""
    now = datetime.now(geo.BUDAPEST)
    base = now.replace(minute=0, second=0, microsecond=0)
    out: list[str] = []
    t = base
    while len(out) < count:
        if t > now:
            out.append(t.strftime("%H:%M"))
        t += timedelta(minutes=interval_min)
    return out


def _next_departures(route: str = "100E", count: int = 3) -> tuple[list[str], bool]:
    """(список часів, чи з реального GTFS)."""
    real = gtfs.next_departures(route, count)
    if real:
        return real, True
    return _synthetic_departures(), False


@router.get("", response_model=TransitResponse)
async def transit(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
) -> TransitResponse:
    nearest = min(
        _STOPS,
        key=lambda s: geo.haversine_km(lat, lon, s["lat"], s["lon"]),
    )
    departures, from_gtfs = _next_departures("100E")
    stop = TransitStop(
        name=nearest["name"],
        lat=nearest["lat"],
        lon=nearest["lon"],
        distance_km=geo.haversine_km(lat, lon, nearest["lat"], nearest["lon"]),
        next_departures=departures,
    )

    bus = TransitOption(
        mode="bus",
        title="100E Airport Express",
        description=(
            "Deák Ferenc tér ↔ Kálvin tér ↔ аеропорт. Курсує цілодобово, ~40 хв до центру. "
            "Ціна 2 500 HUF, оплата банківською картою в автобусі (Budapest Pay&GO). "
            "⚠️ Квиток 100E НЕ діє в автобусі 200E."
            + ("" if from_gtfs else " (розклад орієнтовний — GTFS ще не завантажено)")
        ),
        price_huf=2500,
        duration_min=40,
        nearest_stop=stop,
        url="https://bkk.hu/en/travel-information/airport-express/",
    )

    taxi = TransitOption(
        mode="taxi",
        title="Таксі / Bolt",
        description=(
            "Орієнтовна ціна до центру 9 000–13 000 HUF, 25–40 хв залежно від трафіку. "
            "Офіційна стоянка таксі — перед Terminal 2A/2B."
        ),
        price_huf=11000,
        duration_min=30,
        url="https://bolt.eu",
    )

    return TransitResponse(options=[bus, taxi], updated_at=geo.now_iso())

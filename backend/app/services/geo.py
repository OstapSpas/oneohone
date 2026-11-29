"""Геометрія: haversine-відстань, години роботи, часові зони."""
from __future__ import annotations

import math
from datetime import datetime, time
from zoneinfo import ZoneInfo

BUDAPEST = ZoneInfo("Europe/Budapest")


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Велике коло, метри (без округлення — потрібно для ваги ребер графа)."""
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlam / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Велике коло, км."""
    return round(haversine_m(lat1, lon1, lat2, lon2) / 1000.0, 1)


def airport_distance_km(from_iata: str, to_iata: str) -> float | None:
    from app.services.data import airport

    a, b = airport(from_iata), airport(to_iata)
    if not a or not b:
        return None
    return haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])


def _parse_hhmm(value: str) -> time | None:
    try:
        h, m = value.strip().split(":")
        return time(int(h), int(m))
    except (ValueError, AttributeError):
        return None


def is_open_now(hours: str | None, now: datetime | None = None) -> bool:
    """Підтримує формати: '24/7', '04:30-22:00', '05:00-02:00' (через північ)."""
    if not hours:
        return False
    hours = hours.strip()
    if hours in {"24/7", "24h", "00:00-24:00"}:
        return True

    now = now or datetime.now(BUDAPEST)
    current = now.time()

    # може бути кілька інтервалів через кому: "06:00-10:00,16:00-20:00"
    for chunk in hours.split(","):
        chunk = chunk.strip()
        if "-" not in chunk:
            continue
        start_s, end_s = chunk.split("-", 1)
        start, end = _parse_hhmm(start_s), _parse_hhmm(end_s)
        if not start or not end:
            continue
        if start <= end:
            if start <= current <= end:
                return True
        else:  # через північ
            if current >= start or current <= end:
                return True
    return False


def now_iso() -> str:
    return datetime.now(BUDAPEST).isoformat(timespec="seconds")


def iso(dt: datetime) -> str:
    return dt.isoformat(timespec="minutes")

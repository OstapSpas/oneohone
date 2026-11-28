"""Stand-ins for Backend functions until app/services/* exist (see backend_bridge.py).

Places are REAL data from bud.hu (knowledge/bud_venues.json + a few facilities),
but node_id / x / y / zone are unknown here — Backend's places + graph own those.
Flight and route are fake demo data.
"""
from __future__ import annotations

import datetime as dt
import json
import math
import re
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Budapest")
KNOWLEDGE = Path(__file__).parent / "knowledge"
BUD_FACILITIES_URL = "https://www.bud.hu/en/practical-experience/useful-tips/services-facilities/facilities"
BUD_PRM_URL = "https://www.bud.hu/en/practical-experience/assistance/traveling-with-reduced-mobility"

# ---------------------------------------------------------------- flight

AIRPORTS = {  # lat, lon — for distance_km
    "BUD": (47.4369, 19.2556), "LTN": (51.8747, -0.3683), "STN": (51.8850, 0.2350),
    "LHR": (51.4700, -0.4543), "CDG": (49.0097, 2.5479), "FRA": (50.0379, 8.5622),
    "WAW": (52.1657, 20.9671), "BCN": (41.2974, 2.0833), "FCO": (41.8003, 12.2389),
    "DXB": (25.2532, 55.3657), "JFK": (40.6413, -73.7781), "TLV": (32.0055, 34.8854),
}


def distance_km(from_iata: str, to_iata: str) -> float | None:
    """Great-circle distance (EU261 Art. 7(4) uses the great circle route)."""
    a, b = AIRPORTS.get(from_iata.upper()), AIRPORTS.get(to_iata.upper())
    if not a or not b:
        return None
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return round(2 * 6371.0 * math.asin(math.sqrt(h)), 1)


def _demo_flight() -> dict:
    today = dt.datetime.now(TZ).replace(second=0, microsecond=0)
    dep = today.replace(hour=16, minute=20)
    return {
        "flight_iata": "W62269", "status": "scheduled",
        "scheduled_dep": dep.isoformat(), "estimated_dep": None, "delay_min": None,
        "gate": "A12", "terminal": "2A", "boarding_start": (dep - dt.timedelta(minutes=40)).isoformat(),
        "distance_km": distance_km("BUD", "LTN"),
        "from": "BUD", "to": "LTN", "airline_iata": "W6",
        "source": "mock", "updated_at": dt.datetime.now(TZ).isoformat(timespec="seconds"),
    }


_FLIGHTS: dict[str, dict] = {}


def get_flight(flight_iata: str, date: str | None = None) -> dict | None:
    code = flight_iata.replace(" ", "").upper()
    if code not in _FLIGHTS and code == "W62269":
        _FLIGHTS[code] = _demo_flight()
    return _FLIGHTS.get(code)


def set_demo_flight(flight_iata: str, **changes) -> dict:
    """Mirror of Backend's POST /api/demo/flight (e.g. status='cancelled')."""
    f = get_flight(flight_iata) or {**_demo_flight(), "flight_iata": flight_iata.upper()}
    f.update(changes, updated_at=dt.datetime.now(TZ).isoformat(timespec="seconds"))
    _FLIGHTS[f["flight_iata"]] = f
    return f


# ---------------------------------------------------------------- places

def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", s.lower().replace("’", "")).strip("_")


def _venue_category(v: dict) -> str:
    if v["kind"] == "shop":
        return "shop"
    return "cafe" if (v.get("category") or "").lower() == "cafe" else "food"


_FACILITIES = [  # from bud.hu facilities page; locations as published there
    {"id": "info_skycourt", "name": "Information counter (SkyCourt)", "category": "info",
     "area": "SkyCourt", "hours": None, "url": BUD_FACILITIES_URL},
    {"id": "info_t2b", "name": "Information counter (Terminal 2B departure hall)", "category": "info",
     "area": "Terminal 2B", "hours": None, "url": BUD_FACILITIES_URL},
    {"id": "luggage_storage", "name": "Baggage storage (Excess Baggage Company)", "category": "luggage_storage",
     "area": "unknown (out of hours: Terminal 2B departure level, baggage wrapping unit)",
     "hours": "06:00-22:00", "url": BUD_FACILITIES_URL},
    {"id": "prm_call_points", "name": "PRM assistance call points (16, both terminals)", "category": "prm_assist",
     "area": "Terminal 2A and 2B", "hours": None, "url": BUD_PRM_URL},
    {"id": "medical_first_aid", "name": "First aid via terminal operation staff / doctor on duty",
     "category": "medical", "area": "unknown", "hours": None, "url": BUD_FACILITIES_URL},
]


@lru_cache(maxsize=1)
def _all_places() -> list[dict]:
    venues = json.loads((KNOWLEDGE / "bud_venues.json").read_text(encoding="utf-8"))
    places = [{
        "id": _slug(v["name"]), "name": v["name"], "category": _venue_category(v),
        "subcategory": v.get("category"), "area": v["area"], "weekly_hours": v["hours"],
        "url": v["url"],
    } for v in venues]
    return places + [dict(f) for f in _FACILITIES]


def _hours_today(p: dict, now: dt.datetime) -> str | None:
    if p.get("weekly_hours"):
        return p["weekly_hours"].get(now.strftime("%A").lower())
    return p.get("hours")


def _is_open(hours: str | None, now: dt.datetime) -> bool | None:
    if not hours or not re.fullmatch(r"\d\d:\d\d-\d\d:\d\d", hours):
        return None
    o, c = hours.split("-")
    t = now.strftime("%H:%M")
    if c in ("23:59", "00:00") and o == "00:00":
        return True
    return o <= t < c if o < c else (t >= o or t < c)  # past midnight, e.g. 06:45-02:00


def find_places(category: str | None = None, near_node: str | None = None,
                open_now: bool = False, zone: str | None = None) -> list[dict]:
    now = dt.datetime.now(TZ)
    out = []
    for p in _all_places():
        if category and p["category"] != category:
            continue
        hours = _hours_today(p, now)
        is_open = _is_open(hours, now)
        if open_now and is_open is False:
            continue
        out.append({
            "id": p["id"], "name": p["name"], "category": p["category"], "subcategory": p.get("subcategory"),
            "area": p["area"], "hours_today": hours, "open_now": is_open,
            "node_id": None, "source": "bud.hu", "url": p["url"],
        })
    return out


def get_place(place_id: str) -> dict | None:
    return next((p for p in find_places() if p["id"] == place_id), None)


# ---------------------------------------------------------------- route / hotels / nodes

def route_to(place_id: str, from_node: str | None = None, accessible: bool = False) -> dict | None:
    p = get_place(place_id)
    if not p:
        return None
    steps = [f"Head towards {p['area']}.", f"Follow the signs to {p['name']}."]
    if accessible:
        steps.insert(0, "Use the lifts (step-free route).")
    return {"from_node": from_node or "unknown", "to_node": place_id, "path": [],
            "distance_m": None, "minutes": None, "steps": steps, "source": "mock"}


def find_hotels() -> list[dict]:
    return []  # Backend: OSM Overpass tourism=hotel


def node_name(node_id: str | None) -> str | None:
    return node_id

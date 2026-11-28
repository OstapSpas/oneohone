"""The only place where the AI module calls Backend code (direct import, not HTTP).

Uses Backend's real services when they exist (app.services.flights / data / graph / geo),
otherwise falls back to app/ai/mocks.py (standalone AI development and tests).

Backend's flight service is async; the AI runs in FastAPI worker threads (sync handlers),
so async calls go through anyio.from_thread (or asyncio.run in scripts/tests).
Everything returned here is plain JSON-able dicts.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Any

from app.ai import mocks

log = logging.getLogger(__name__)

try:  # Backend services
    from app.services import data as _data
    from app.services import flights as _flights
    from app.services import geo as _geo
    from app.services import graph as _graph
    HAVE_BACKEND = True
except ImportError:  # pragma: no cover - standalone AI branch
    HAVE_BACKEND = False

DEFAULT_START_NODE = "skycourt"   # route start when the passenger's location is unknown


def _plain(x: Any) -> Any:
    if hasattr(x, "model_dump"):
        return x.model_dump(by_alias=True)
    if isinstance(x, list):
        return [_plain(i) for i in x]
    return x


def _run_async(fn, *args):
    try:
        import anyio.from_thread
        return anyio.from_thread.run(fn, *args)      # inside a FastAPI worker thread
    except RuntimeError:
        return asyncio.run(fn(*args))                 # scripts / plain tests


def origin(name: str) -> str:
    """'backend' or 'mock' — used in confidence/about_sources."""
    return "backend" if HAVE_BACKEND else "mock"


# ---------------------------------------------------------------- flights

def get_flight(flight_iata: str, date: str | None = None, *, ticket: dict | None = None) -> dict | None:
    """Flight status. With the passenger's ticket for the same flight, its date and route
    (from/to) are used, so the AI sees the same flight as the app, not an invented route."""
    origin = dest = None
    t = ticket or {}
    if (t.get("flight_iata") or "").upper() == (flight_iata or "").upper():
        date = date or t.get("date") or None
        origin, dest = t.get("from") or None, t.get("to") or None
    if not HAVE_BACKEND:
        return mocks.get_flight(flight_iata, date)
    try:
        return _plain(_run_async(_flights.get_flight, flight_iata, date, origin, dest))
    except Exception as e:  # noqa: BLE001
        log.warning("get_flight(%s) failed: %s", flight_iata, e)
        return None


def set_demo_flight(flight_iata: str, **changes) -> dict:
    """Same switch as POST /api/demo/flight (e.g. status='cancelled')."""
    if not HAVE_BACKEND:
        return mocks.set_demo_flight(flight_iata, **changes)
    from app.models.schemas import DemoFlightRequest
    req = DemoFlightRequest(flight_iata=flight_iata, status=changes.pop("status", "scheduled"), **changes)
    return _plain(_flights.set_demo_flight(req))


def clear_demo() -> None:
    if HAVE_BACKEND:
        _flights.clear_demo_overrides()
    mocks._FLIGHTS.clear()


def distance_km(from_iata: str, to_iata: str) -> float | None:
    if HAVE_BACKEND:
        return _geo.airport_distance_km(from_iata, to_iata)
    return mocks.distance_km(from_iata, to_iata)


# ---------------------------------------------------------------- places / routes

def resolve_node(ref: str | None) -> str | None:
    """Node id from what the model / app passes: 'gate_a1', 'A1', 'Gate A1', a place id..."""
    if not ref or not HAVE_BACKEND:
        return ref
    ref = ref.strip()
    for cand in (ref, ref.lower(), "gate_" + ref.lower().replace("gate", "").replace(" ", "")):
        node = _graph.resolve_point(cand)
        if node:
            return node
    return None


def _place_view(p: dict) -> dict:
    hours = p.get("hours")
    return {
        "id": p["id"], "name": p["name"], "category": p.get("category"),
        "area": p.get("description") or p.get("zone"), "zone": p.get("zone"), "floor": p.get("floor"),
        "hours_today": hours, "open_now": _geo.is_open_now(hours) if hours else None,
        "accessible": p.get("accessible"), "node_id": p.get("node_id"),
        "source": p.get("source"), "url": p.get("url"),
    }


def find_places(category: str | None = None, near_node: str | None = None,
                open_now: bool = False, zone: str | None = None) -> list[dict]:
    if not HAVE_BACKEND:
        return mocks.find_places(category=category, near_node=near_node, open_now=open_now, zone=zone)
    items = list(_data.places())
    if category:
        items = [p for p in items if p.get("category") == category]
    if zone:
        items = [p for p in items if p.get("zone") == zone]
    if open_now:
        items = [p for p in items if _geo.is_open_now(p.get("hours"))]
    node = resolve_node(near_node)
    if node:  # nearest first, by walking distance on the terminal graph
        items.sort(key=lambda p: _graph.distance_between_nodes(node, p["node_id"]) or 10_000)
    return [_place_view(p) for p in items]


def get_place(place_id: str) -> dict | None:
    if not HAVE_BACKEND:
        return mocks.get_place(place_id)
    p = _data.place_index().get(place_id)
    return _place_view(p) if p else None


def airport_name(iata: str) -> str | None:
    """'Lisbon Humberto Delgado' for 'LIS' (data/airports.json); None if unknown."""
    if not HAVE_BACKEND or not iata:
        return None
    a = _data.airport(iata)
    return a.get("name") if a else None


def info_place_id() -> str:
    """The information counter the assistant routes to when it has no source."""
    if not HAVE_BACKEND:
        return "info_skycourt"
    infos = [p for p in _data.places() if p.get("category") == "info"]
    sky = next((p for p in infos if "sky" in p["id"].lower()), None)
    return (sky or (infos[0] if infos else {"id": "info_skycourt"}))["id"]


def route_to(place_id: str, from_node: str | None = None, accessible: bool = False) -> dict | None:
    if not HAVE_BACKEND:
        return mocks.route_to(place_id, from_node=from_node, accessible=accessible)
    start = resolve_node(from_node) or DEFAULT_START_NODE
    r = _graph.route_to(start, place_id, accessible=accessible)
    if r is None:
        return None
    out = _plain(r)
    out.pop("path", None)  # coordinates are for the map, not for the LLM
    if not resolve_node(from_node):
        out["note"] = f"Passenger location unknown; route shown from {node_name(start)}."
    return out


def node_name(node_id: str | None) -> str | None:
    if not node_id:
        return None
    if not HAVE_BACKEND:
        return mocks.node_name(node_id)
    n = _data.node_index().get(node_id)
    if n:
        return n.get("label") or node_id
    p = _data.place_index().get(node_id)
    return p["name"] if p else node_id


def node_exists(node_id: str) -> bool:
    return bool(HAVE_BACKEND and node_id in _data.node_index())


def node_coords(node_id: str | None) -> dict | None:
    """Координати вузла або місця — щоб намалювати «ви тут» на карті.

    `node_id` з `/api/locate` буває і вузлом графа (`security`), і місцем
    (`gate_a2`), тому перевіряємо обидва індекси. None — координат немає.
    """
    if not node_id or not HAVE_BACKEND:
        return None
    n = _data.node_index().get(node_id)
    if n and n.get("lat") is not None:
        return {"lat": n["lat"], "lon": n["lon"], "floor": n.get("floor")}
    p = _data.place_index().get(node_id)
    if p and p.get("lat") is not None:
        return {"lat": p["lat"], "lon": p["lon"], "floor": p.get("floor")}
    return None


def find_hotels() -> list[dict]:
    if not HAVE_BACKEND:
        return mocks.find_hotels()
    bud = _data.airport("BUD") or {"lat": 47.4369, "lon": 19.2556}
    out = []
    for h in _data.hotels():
        d = h.get("distance_km") or _geo.haversine_km(bud["lat"], bud["lon"], h["lat"], h["lon"])
        out.append({**h, "distance_km": round(d, 1), "source": h.get("source", "OSM")})
    return sorted(out, key=lambda h: h["distance_km"])


def signs() -> list[dict]:
    """Backend's sign registry ({node_id, expected_texts}) — real graph node ids."""
    return list(_data.signs()) if HAVE_BACKEND else []

"""The only place where the AI module calls Backend code (direct import, not HTTP).

Backend: implement these in app/services/ with these names and signatures and the
agent picks them up automatically; until then app/ai/mocks.py is used.

    app/services/flight.py   get_flight(flight_iata, date=None) -> FlightStatus | dict | None
                             distance_km(from_iata, to_iata) -> float | None
    app/services/places.py   find_places(category=None, near_node=None, open_now=False, zone=None) -> list[Place | dict]
                             get_place(place_id) -> Place | dict | None
    app/services/graph.py    route_to(place_id, from_node=None, accessible=False) -> Route | dict | None
                             node_name(node_id) -> str | None      # "Gate A12", "SkyCourt security"
    app/services/hotels.py   find_hotels() -> list[dict]

Pydantic models are converted to dicts here, so the agent only ever sees JSON.
"""
from __future__ import annotations

import importlib
import logging
from typing import Any, Callable

from app.ai import mocks

log = logging.getLogger(__name__)

_SPEC = {
    "get_flight": "app.services.flight",
    "distance_km": "app.services.flight",
    "find_places": "app.services.places",
    "get_place": "app.services.places",
    "route_to": "app.services.graph",
    "node_name": "app.services.graph",
    "find_hotels": "app.services.hotels",
}


def _resolve(name: str) -> tuple[Callable, str]:
    try:
        fn = getattr(importlib.import_module(_SPEC[name]), name)
        return fn, "backend"
    except (ImportError, AttributeError):
        return getattr(mocks, name), "mock"


def _plain(x: Any) -> Any:
    if hasattr(x, "model_dump"):
        return x.model_dump(by_alias=True)
    if isinstance(x, list):
        return [_plain(i) for i in x]
    return x


def call(name: str, *args, **kwargs) -> Any:
    fn, origin = _resolve(name)
    return _plain(fn(*args, **kwargs))


def origin(name: str) -> str:
    """'backend' or 'mock' — useful for confidence and debugging."""
    return _resolve(name)[1]


def get_flight(flight_iata: str, date: str | None = None) -> dict | None:
    return call("get_flight", flight_iata, date)


def distance_km(from_iata: str, to_iata: str) -> float | None:
    return call("distance_km", from_iata, to_iata)


def find_places(category: str | None = None, near_node: str | None = None,
                open_now: bool = False, zone: str | None = None) -> list[dict]:
    return call("find_places", category=category, near_node=near_node, open_now=open_now, zone=zone)


def get_place(place_id: str) -> dict | None:
    return call("get_place", place_id)


def route_to(place_id: str, from_node: str | None = None, accessible: bool = False) -> dict | None:
    return call("route_to", place_id, from_node=from_node, accessible=accessible)


def node_name(node_id: str | None) -> str | None:
    return call("node_name", node_id) if node_id else None


def find_hotels() -> list[dict]:
    return call("find_hotels")

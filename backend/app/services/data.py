"""Завантаження й кешування JSON-даних. Дані незмінні на час роботи — читаємо ліниво."""
from __future__ import annotations

import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.config import DATA_DIR

log = logging.getLogger("data")


def _load(name: str) -> dict[str, Any]:
    path: Path = DATA_DIR / name
    if not path.exists():
        log.warning("Файл даних відсутній: %s -> повертаю порожню структуру", path)
        return {}
    try:
        with path.open(encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as exc:
        log.error("Некоректний JSON у %s: %s", path, exc)
        return {}


@lru_cache(maxsize=1)
def airports() -> dict[str, Any]:
    """{"schengen_countries": [...], "airports": {IATA: {...}}}"""
    return _load("airports.json")


@lru_cache(maxsize=1)
def airport_index() -> dict[str, dict[str, Any]]:
    return airports().get("airports", {})


@lru_cache(maxsize=1)
def places() -> list[dict[str, Any]]:
    return _load("places.json").get("places", [])


@lru_cache(maxsize=1)
def place_index() -> dict[str, dict[str, Any]]:
    return {p["id"]: p for p in places()}


@lru_cache(maxsize=1)
def nodes() -> list[dict[str, Any]]:
    return _load("nodes.json").get("nodes", [])


@lru_cache(maxsize=1)
def node_index() -> dict[str, dict[str, Any]]:
    return {n["id"]: n for n in nodes()}


@lru_cache(maxsize=1)
def graph_meta() -> dict[str, Any]:
    return _load("nodes.json").get("meta", {})


@lru_cache(maxsize=1)
def edges() -> list[dict[str, Any]]:
    return _load("edges.json").get("edges", [])


@lru_cache(maxsize=1)
def hotels() -> list[dict[str, Any]]:
    return _load("hotels.json").get("hotels", [])


@lru_cache(maxsize=1)
def signs() -> list[dict[str, Any]]:
    return _load("signs.json").get("signs", [])


def airport(iata: str) -> dict[str, Any] | None:
    return airport_index().get((iata or "").upper())


def is_schengen_airport(iata: str) -> bool:
    a = airport(iata)
    return bool(a and a.get("schengen"))

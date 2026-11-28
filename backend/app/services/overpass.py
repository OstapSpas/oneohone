"""services/overpass.py — вивантаження POI та готелів з OpenStreetMap.

Запуск (з теки backend/, потрібна мережа):
    ./.venv/bin/python -m app.services.overpass places   # -> data/places_osm.json
    ./.venv/bin/python -m app.services.overpass hotels   # -> data/hotels_osm.json
    ./.venv/bin/python -m app.services.overpass all

Результат — чорновий: його треба звірити з розміткою Front 2 (x, y, node_id)
і злити в data/places.json вручну. Скрипт ніколи не перезаписує робочі файли.

Overpass має ліміти: не запускайте частіше, ніж раз на кілька хвилин.
"""
from __future__ import annotations

import json
import sys
import time
from typing import Any

import httpx

from app.config import DATA_DIR

OVERPASS_URL = "https://overpass-api.de/api/interpreter"

# Дзеркала — головний сервер часто віддає 502 під навантаженням
OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

# BUD: 47.4337, 19.2617 — точка в терміналі; шукаємо в радіусі 1500 м
BUD_LAT, BUD_LON = 47.4337, 19.2617
BUD_RADIUS = 1500

# те, що реально треба на карті терміналу
AMENITY_RE = "restaurant|cafe|fast_food|bar|pub|toilets|pharmacy|atm|bureau_de_change|information|left_luggage|clinic|first_aid|bench|drinking_water"

# Кілька дрібних запитів працюють надійніше, ніж один великий
PLACES_QUERIES = {
    "gates": f'[out:json][timeout:60];nwr(around:{BUD_RADIUS},{BUD_LAT},{BUD_LON})["aeroway"="gate"];out center tags;',
    "amenities": f'[out:json][timeout:60];nwr(around:{BUD_RADIUS},{BUD_LAT},{BUD_LON})["amenity"~"{AMENITY_RE}"];out center tags;',
    "shops": f'[out:json][timeout:60];nwr(around:{BUD_RADIUS},{BUD_LAT},{BUD_LON})["shop"];out center tags;',
}

HOTELS_QUERY = f'[out:json][timeout:60];nwr(around:{BUD_RADIUS},{BUD_LAT},{BUD_LON})["tourism"="hotel"];out center tags;'

# OSM amenity -> наша категорія з контракту (schemas.PlaceCategory)
CATEGORY_MAP = {
    "restaurant": "food",
    "fast_food": "food",
    "bar": "food",
    "pub": "food",
    "cafe": "cafe",
    "toilets": "toilet",
    "pharmacy": "pharmacy",
    "atm": "atm",
    "bureau_de_change": "shop",
    "information": "info",
    "left_luggage": "luggage_storage",
    "clinic": "medical",
    "first_aid": "medical",
    "bench": "seating",
    "drinking_water": "seating",
}


def _run(query: str) -> dict[str, Any]:
    """Запит до Overpass із перебором дзеркал і ретраями.

    Overpass відхиляє запити без User-Agent (HTTP 406).
    ВАЖЛИВО: UA має бути простим — рядки з дужками/«;» сервер теж відкидає.
    """
    headers = {"User-Agent": "BUD-Buddy/1.0"}
    last_error: Exception | None = None

    for mirror in OVERPASS_MIRRORS:
        for attempt in range(2):
            try:
                with httpx.Client(timeout=120.0, headers=headers, follow_redirects=True) as client:
                    resp = client.post(mirror, data={"data": query})
                    # 429/502/503/504 — сервер Overpass перевантажений
                    if resp.status_code in (429, 502, 503, 504):
                        last_error = RuntimeError(f"{mirror} -> HTTP {resp.status_code}")
                        print(f"    {mirror}: HTTP {resp.status_code}, повтор...")
                        time.sleep(4 * (attempt + 1))
                        continue
                    resp.raise_for_status()
                    return resp.json()
            except (httpx.HTTPError, ValueError) as exc:
                last_error = exc
                time.sleep(3)

    raise RuntimeError(f"Overpass недоступний: {last_error}")


def _tag(tags: dict[str, str], *keys: str) -> str | None:
    for k in keys:
        v = tags.get(k)
        if v:
            return v
    return None


def _category(tags: dict[str, str]) -> str | None:
    if tags.get("aeroway") == "gate":
        return "gate"
    if tags.get("shop"):
        return "shop"
    amenity = tags.get("amenity")
    if amenity:
        return CATEGORY_MAP.get(amenity)
    if tags.get("tourism") == "information":
        return "info"
    return None


def fetch_places() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[tuple] = set()

    for label, query in PLACES_QUERIES.items():
        print(f"  запит: {label}")
        try:
            data = _run(query)
        except RuntimeError as exc:
            print(f"  ! {label} пропущено: {exc}")
            continue

        for el in data.get("elements", []):
            tags = el.get("tags") or {}
            category = _category(tags)
            if not category:
                continue
            name = _tag(tags, "name:en", "name", "ref", "operator")
            if not name:
                continue
            center = el.get("center") or {}
            lat = center.get("lat") or el.get("lat")
            lon = center.get("lon") or el.get("lon")
            if lat is None or lon is None:
                continue

            key = (el.get("type"), el.get("id"))
            if key in seen:
                continue
            seen.add(key)

            out.append(
                {
                    "osm_id": el.get("id"),
                    "osm_type": el.get("type"),
                    "name": name,
                    "category": category,
                    "lat": round(lat, 6),
                    "lon": round(lon, 6),
                    "hours": tags.get("opening_hours"),
                    "level": tags.get("level"),
                    "wheelchair": tags.get("wheelchair"),
                    "phone": tags.get("phone"),
                    "website": tags.get("website"),
                    "description": tags.get("description:en") or tags.get("description"),
                    "source": "OSM/Overpass",
                }
            )

    # стабільне сортування: спершу за категорією, потім за назвою
    out.sort(key=lambda p: (p["category"], p["name"]))
    return out


def fetch_hotels() -> list[dict[str, Any]]:
    data = _run(HOTELS_QUERY)
    out: list[dict[str, Any]] = []
    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        name = _tag(tags, "name:en", "name")
        center = el.get("center") or {}
        lat = center.get("lat") or el.get("lat")
        lon = center.get("lon") or el.get("lon")
        if not name or lat is None or lon is None:
            continue
        out.append(
            {
                "osm_id": el.get("id"),
                "name": name,
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "address": _tag(tags, "addr:street", "address"),
                "stars": tags.get("stars"),
                "phone": tags.get("phone"),
                "website": tags.get("website"),
                "source": "OSM/Overpass",
            }
        )
    out.sort(key=lambda h: h["name"])
    return out


def _write(name: str, items: list[dict[str, Any]], comment: str) -> None:
    path = DATA_DIR / name
    payload = {"_comment": comment, "generated_by": "app/services/overpass.py", "items": items}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"  {path.relative_to(DATA_DIR.parent)} -> {len(items)} записів")


def main(argv: list[str]) -> int:
    what = (argv[1] if len(argv) > 1 else "all").lower()
    if what not in {"places", "hotels", "all"}:
        print("Використання: python -m app.services.overpass [places|hotels|all]")
        return 2

    if what in {"places", "all"}:
        print("Overpass: POI терміналу...")
        _write(
            "places_osm.json",
            fetch_places(),
            "Чернетка POI з OpenStreetMap. Звірити з розміткою Front 2 і злити в places.json.",
        )
    if what in {"hotels", "all"}:
        print("Overpass: готелі...")
        _write(
            "hotels_osm.json",
            fetch_hotels(),
            "Чернетка готелів з OpenStreetMap. Доповнити distance_km і злити в hotels.json.",
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

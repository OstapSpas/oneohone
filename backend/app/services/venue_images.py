"""Place photos.

1. the venue's own photo: data/venue_images.json (tools/fetch_venue_images.py), bud.hu page ->
   og:image link; pictures stay on bud.hu (their content);
2. otherwise a generic photo for places every airport has (toilets, ATMs, currency exchange,
   seating, info desk, assistance, lockers, lounge, pharmacy, first aid):
   data/category_images.json, Wikimedia Commons, free licences — works at any airport;
3. otherwise none: the app shows the category tile (cafés/restaurants/shops on purpose: free
   photos of them show other brands).
CC BY/BY-SA photos come with image_credit, which must be shown with the picture.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache

from app import config

_EXCHANGE = re.compile(r"exchange|interchange|cambio|bureau de change|wechsel", re.I)


def _load(name: str, key: str) -> dict:
    try:
        return json.loads((config.DATA_DIR / name).read_text(encoding="utf-8")).get(key, {})
    except (OSError, ValueError):
        return {}


@lru_cache(maxsize=1)
def images() -> dict[str, str]:
    return _load("venue_images.json", "images")


@lru_cache(maxsize=1)
def category_images() -> dict[str, dict]:
    return _load("category_images.json", "categories")


def image_for(page_url: str | None) -> str | None:
    return images().get((page_url or "").strip()) if page_url else None


def photo_for(place: dict) -> tuple[str | None, str | None]:
    """-> (image_url, image_credit) for a place dict (curated or OSM map place)."""
    own = image_for(place.get("url"))
    if own:
        return own, None
    category = place.get("category")
    if _EXCHANGE.search(f"{place.get('id', '')} {place.get('name', '')}"):
        category = "exchange"
    generic = category_images().get(category or "")
    if generic:
        return generic["image_url"], generic.get("credit")
    return None, None

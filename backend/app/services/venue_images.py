"""Venue photo links (data/venue_images.json, tools/fetch_venue_images.py): bud.hu page -> image URL.
Pictures stay on bud.hu (their content): the app loads them from there."""
from __future__ import annotations

import json
from functools import lru_cache

from app import config


@lru_cache(maxsize=1)
def images() -> dict[str, str]:
    try:
        raw = json.loads((config.DATA_DIR / "venue_images.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return raw.get("images", {})


def image_for(page_url: str | None) -> str | None:
    return images().get((page_url or "").strip()) if page_url else None

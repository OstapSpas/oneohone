"""Злити чернетку OSM (data/places_osm.json) у робочий places.json.

Що робить:
  * для кожного нашого Place шукає найкращий збіг серед OSM POI (rapidfuzz);
  * записує lat / lon / osm_id, якщо збіг достатньо впевнений;
  * НЕ змінює id, node_id, x, y, zone, floor — розмітка Front 2 лишається як є;
  * робить резервну копію places.json.bak.

Запуск:
    ./.venv/bin/python -m tools.enrich_places            # застосувати
    ./.venv/bin/python -m tools.enrich_places --dry-run  # тільки показати
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from rapidfuzz import fuzz

DATA = Path(__file__).resolve().parent.parent / "data"
PLACES = DATA / "places.json"
OSM = DATA / "places_osm.json"

# наші категорії -> категорії OSM, серед яких шукаємо
COMPATIBLE = {
    "gate": {"gate"},
    "cafe": {"cafe"},
    "food": {"food", "cafe"},
    "shop": {"shop"},
    "atm": {"atm"},
    "toilet": {"toilet"},
    "pharmacy": {"pharmacy"},
    "info": {"info"},
    "seating": {"seating"},
    "medical": {"medical"},
    "prm_assist": {"info"},
    "lounge": {"food", "shop"},
    "luggage_storage": {"shop"},
    "security": set(),
    "passport": set(),
    "exit": set(),
}

MIN_SCORE = 88.0

# Ручні відповідники ЛИШЕ там, де це справді той самий заклад.
# Наш id -> точна назва в OSM (або кілька варіантів).
# Свідомо НЕ мапимо «схожі» заклади: координати чужого кафе гірші за відсутні.
ALIASES: dict[str, tuple[str, ...]] = {
    "cafe_costa_skycourt": ("costa",),
    "food_burger_pb": ("burger king",),
    "shop_news_pa": ("relay",),
    "exchange_land": ("interchange",),
    "shop_duty_sky": ("heinemann duty free", "heinemann"),
    "lounge_sky": ("celebi platinum lounge",),
}


def _aliases_for(place: dict) -> tuple[str, ...]:
    """Точні назви в OSM для цього місця."""
    if place["category"] == "gate":
        # "Gate A2" -> "a2"
        return (place["name"].replace("Gate", "").strip().lower(),)
    return ALIASES.get(place["id"], ())


def main(argv: list[str]) -> int:
    dry = "--dry-run" in argv

    if not OSM.exists():
        print(f"Немає {OSM.name}. Спершу: python -m app.services.overpass places")
        return 1

    ours = json.loads(PLACES.read_text(encoding="utf-8"))
    osm_items = json.loads(OSM.read_text(encoding="utf-8"))["items"]

    used: set[tuple] = set()
    matched = 0

    print(f"{'наше місце':28s} {'->':3s} {'OSM':30s} {'score':>6s}")
    print("-" * 74)

    for place in ours["places"]:
        aliases = _aliases_for(place)
        if not aliases:
            continue

        best, best_score = None, 0.0
        for item in osm_items:
            key = (item.get("osm_type"), item.get("osm_id"))
            if key in used:
                continue

            candidate = item["name"].lower()
            score = 0.0
            for alias in aliases:
                if alias == candidate:
                    score = 100.0
                    break
                # допускаємо лише впевнений частковий збіг («Heinemann Duty Free
                # & Travel Value» ~ «heinemann duty free»)
                if fuzz.partial_ratio(alias, candidate) >= 95.0:
                    score = max(score, 90.0)

            if score > best_score:
                best, best_score = item, score

        if best and best_score >= MIN_SCORE:
            used.add((best.get("osm_type"), best.get("osm_id")))
            matched += 1
            print(
                f"{place['name'][:28]:28s} -> {best['name'][:30]:30s} {best_score:6.1f}"
                f"  {best['lat']:.5f},{best['lon']:.5f}"
            )
            place["lat"] = best["lat"]
            place["lon"] = best["lon"]
            place["osm_id"] = best["osm_id"]
            if best.get("hours") and not place.get("hours"):
                place["hours"] = best["hours"]
            # floor і x/y НЕ перезаписуємо: план терміналу схематичний, а рівні
            # в OSM (level) стосуються фізичної будівлі, не нашої розмітки.
            place["source"] = "OSM/Overpass"
        else:
            print(f"{place['name'][:28]:28s} --  (збігу немає, лишаю ручні дані)")

    print("-" * 74)
    print(f"збігів: {matched} / {len(ours['places'])}")

    if dry:
        print("--dry-run: файл не змінено")
        return 0

    shutil.copy2(PLACES, PLACES.with_suffix(".json.bak"))
    PLACES.write_text(json.dumps(ours, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"записано {PLACES.name} (резервна копія {PLACES.name}.bak)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

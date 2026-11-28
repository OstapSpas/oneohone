"""Калібрування плану терміналу та збагачення places.json реальними POI з OSM.

Ідея
----
`nodes.json` описує граф у пікселях плану (1600×1100). OSM дає справжні
широту/довготу. Між ними є афінне перетворення (масштаб + поворот + зсув).
Ми відновлюємо його методом найменших квадратів на впевнених парах
«наше місце ↔ POI з OSM» (гейти A1–A4, B2–B4, відомі кафе/магазини).

Далі:
  * кожен реальний POI з OSM проєктується в пікселі;
  * прив'язується до найближчого вузла графа (node_id), успадковує зону;
  * додається в places.json як повноцінна точка.

Наші «функціональні» місця (туалети, аптека, security, PRM, вихід…) лишаються
незмінними — їх у OSM або немає, або вони не прив'язані до графа.

Запуск:
    ./.venv/bin/python -m tools.merge_osm --dry-run
    ./.venv/bin/python -m tools.merge_osm
"""
from __future__ import annotations

import json
import math
import shutil
import sys
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parent.parent / "data"
PLACES = DATA / "places.json"
NODES = DATA / "nodes.json"
OSM = DATA / "places_osm.json"

# наше id -> точна назва в OSM (для калібрування афінного перетворення)
CALIBRATION: dict[str, str] = {
    "gate_a1": "A1",
    "gate_a2": "A2",
    "gate_a3": "A3",
    "gate_a4": "A4",
    "gate_b2": "B2",
    "gate_b3": "B3",
    "gate_b4": "B4",
    "cafe_starbucks_skycourt": "Starbucks",
    "food_negroni_2b": "Negroni",
    "shop_heinemann_skycourt": "Heinemann",
    "exchange_land": "Interchange",
    "atm_land": "Euronet Worldwide",
}

# категорії, які беремо з OSM (їх координати надійні)
WANTED = frozenset({"gate", "cafe", "food", "shop", "atm"})

# «функціональні» місця: у OSM їх або немає, або вони не прив'язані до графа
KEEP_MANUAL = frozenset({
    "toilet", "pharmacy", "info", "seating", "medical", "prm_assist",
    "lounge", "luggage_storage", "security", "passport", "exit",
})

# два POI ближче цього — це дубль (неточність OSM), не нова точка
MIN_DISTANCE_PX = 5.0

PLAN_WIDTH = 1600
PLAN_HEIGHT = 1100


def _fit_affine(pairs: list[tuple[float, float, float, float]]) -> np.ndarray:
    """(x, y) -> (lat, lon) найменшими квадратами. Повертає матрицю 2×3."""
    src = np.array([[x, y, 1.0] for x, y, _, _ in pairs])
    lat = np.array([la for _, _, la, _ in pairs])
    lon = np.array([lo for _, _, _, lo in pairs])
    lat_coef, *_ = np.linalg.lstsq(src, lat, rcond=None)
    lon_coef, *_ = np.linalg.lstsq(src, lon, rcond=None)
    return np.vstack([lat_coef, lon_coef])


def _px_to_geo(matrix: np.ndarray, x: float, y: float) -> tuple[float, float]:
    v = matrix @ np.array([x, y, 1.0])
    return float(v[0]), float(v[1])


def _geo_to_px(matrix: np.ndarray, lat: float, lon: float) -> tuple[float, float]:
    """Обернене перетворення: перші два стовпці утворюють 2×2 матрицю."""
    a = matrix[:, :2]
    b = matrix[:, 2]
    solved = np.linalg.solve(a, np.array([lat, lon]) - b)
    return float(solved[0]), float(solved[1])


_TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "h", "ґ": "g", "д": "d", "е": "e", "є": "ye",
    "ж": "zh", "з": "z", "и": "y", "і": "i", "ї": "yi", "й": "y", "к": "k", "л": "l",
    "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch", "ь": "",
    "ю": "yu", "я": "ya",
    "á": "a", "é": "e", "í": "i", "ó": "o", "ö": "o", "ő": "o", "ú": "u", "ü": "u", "ű": "u",
}


def _slug(name: str, fallback: int) -> str:
    tr = str.maketrans(_TRANSLIT)
    out: list[str] = []
    for ch in name.lower().translate(tr):
        if ch.isalnum():
            out.append(ch)
        elif out and out[-1] != "_":
            out.append("_")
    slug = "".join(out).strip("_")[:28]
    return slug or f"poi_{fallback}"


def main(argv: list[str]) -> int:
    dry = "--dry-run" in argv

    if not OSM.exists():
        print(f"Немає {OSM.name}. Спершу: python -m app.services.overpass places")
        return 1

    ours = json.loads(PLACES.read_text(encoding="utf-8"))
    nodes = {n["id"]: n for n in json.loads(NODES.read_text(encoding="utf-8"))["nodes"]}
    osm_items = json.loads(OSM.read_text(encoding="utf-8"))["items"]
    by_id = {p["id"]: p for p in ours["places"]}

    # --- 1. пари для калібрування ---
    pairs: list[tuple[float, float, float, float]] = []
    for place_id, needle in CALIBRATION.items():
        place = by_id.get(place_id)
        if not place:
            print(f"  ! калібрування: немає місця {place_id}")
            continue
        hit = next((i for i in osm_items if i["name"].lower() == needle.lower()), None)
        if not hit:
            print(f"  ! калібрування: немає OSM «{needle}»")
            continue
        pairs.append((place["x"], place["y"], hit["lat"], hit["lon"]))

    if len(pairs) < 4:
        print(f"Замало пар для калібрування ({len(pairs)}). Потрібно ≥4.")
        return 1

    matrix = _fit_affine(pairs)

    errors = []
    for x, y, lat, lon in pairs:
        px, py = _geo_to_px(matrix, lat, lon)
        errors.append(math.hypot(px - x, py - y))
    print(f"Калібрування: {len(pairs)} пар, середня похибка "
          f"{sum(errors) / len(errors):.1f} px, макс {max(errors):.1f} px")

    # --- 2. нові POI з OSM ---
    existing_xy = [(p["x"], p["y"], p["id"]) for p in ours["places"]]
    existing_names = {p["name"].lower() for p in ours["places"]}

    added: list[dict] = []
    for idx, item in enumerate(osm_items):
        if item["category"] not in WANTED:
            continue
        if item["name"].lower() in existing_names:
            continue

        x, y = _geo_to_px(matrix, item["lat"], item["lon"])
        if not (0 <= x <= PLAN_WIDTH and 0 <= y <= PLAN_HEIGHT):
            continue
        if any(math.hypot(x - ex, y - ey) < MIN_DISTANCE_PX for ex, ey, _ in existing_xy):
            continue

        node_id = min(nodes, key=lambda nid: math.hypot(x - nodes[nid]["x"], y - nodes[nid]["y"]))
        node = nodes[node_id]

        floor = node.get("floor", 1)
        level = item.get("level")
        if level and str(level).isdigit():
            floor = int(level)

        place_id = _slug(item["name"], idx)
        taken = {p["id"] for p in ours["places"]} | {p["id"] for p in added}
        base = place_id
        n = 2
        while place_id in taken:
            place_id = f"{base}_{n}"
            n += 1

        wheelchair = item.get("wheelchair")
        added.append({
            "id": place_id,
            "name": item["name"],
            "category": item["category"],
            "node_id": node_id,
            "x": round(x, 1),
            "y": round(y, 1),
            "floor": floor,
            "zone": node.get("zone", "airside_schengen"),
            "hours": item.get("hours"),
            "accessible": (wheelchair != "no") if wheelchair else None,
            "source": "OSM/Overpass",
            "description": item.get("description"),
            "lat": item["lat"],
            "lon": item["lon"],
            "osm_id": item.get("osm_id"),
        })
        existing_xy.append((x, y, place_id))

    print(f"Нових POI з OSM: {len(added)}")
    for p in added[:15]:
        print(f"  + {p['category']:6s} {p['name'][:34]:34s} -> {p['node_id']:12s} "
              f"({p['x']:.0f},{p['y']:.0f}) {p['zone']}")
    if len(added) > 15:
        print(f"  … ще {len(added) - 15}")

    if dry:
        print("--dry-run: файл не змінено")
        return 0

    # --- 3. запис ---
    ours["places"].extend(added)
    shutil.copy2(PLACES, PLACES.with_suffix(".json.bak"))
    PLACES.write_text(json.dumps(ours, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Записано {PLACES.name}: {len(ours['places'])} місць "
          f"(резервна копія {PLACES.name}.bak)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

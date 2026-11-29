"""build_schematic_osm.py — СПРАВЖНЯ схема поверхів термінала з OpenStreetMap.

Запуск (з теки backend/, потрібна мережа ОДИН раз):
    ./.venv/bin/python tools/build_schematic_osm.py
    ./.venv/bin/python tools/build_schematic_osm.py --offline     # з кешу
    ./.venv/bin/python tools/build_schematic_osm.py --scale 2.0

ЩО ЦЕ РОБИТЬ
------------
Тягне з OpenStreetMap реальні indoor-полігони термінала BUD, проєктує їх у
локальні метри і малює**окрему схему на кожен поверх** (0 = прибуття,
1 = відправлення, 2 = мезонін/галерея).

Це не супутниковий знімок і не малюнок «від руки»: контури будівлі, зали,
магазини, галереї й гейти — усе з реальних OSM-даних з теґами `level`.

Результат:
    data/map/schematic.json       маніфест: поверхи, межі, шари, гейти
    data/map/schematic_0.svg      поверх 0 — прибуття
    data/map/schematic_1.svg      поверх 1 — відправлення
    data/map/schematic_2.svg      поверх 2 — мезонін
    data/map/osm_indoor_cache.json  сирий кеш OSM (щоб працювати офлайн)

Джерело даних: OpenStreetMap, ODbL. Атрибуція обов'язкова.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

BASE_DIR = BACKEND_DIR
DATA_DIR = BASE_DIR / "data"
MAP_DIR = DATA_DIR / "map"
CACHE = MAP_DIR / "osm_indoor_cache.json"

AIRPORT = "BUD"
LAT0, LON0 = 47.4337, 19.2617
RADIUS = 800

# --- палітра --------------------------------------------------------------
BG = "#F7F9FC"
BUILDING_FILL = "#FFFFFF"
BUILDING_STROKE = "#C7D0DF"
HALL_FILL = "#E8EEF7"
HALL_STROKE = "#B9C6DA"
ROOM_FILL = "#F0EBF7"
ROOM_STROKE = "#C9BAD9"
PASSAGE_FILL = "#E4F0E8"
GATE_FILL = "#2F6FD0"
GATE_TEXT = "#FFFFFF"
CONNECTOR_FILL = "#8A94A6"
LABEL = "#4A5568"
TITLE = "#2D3748"

FONT = (
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, "
    "'Helvetica Neue', Arial, sans-serif"
)

FLOOR_LABEL = {0: "Arrivals", 1: "Departures", 2: "Mezzanine"}

# OSM way -> стиль. `indoor=yes` без `area` — це зазвичай зал/прохід,
# `indoor=area` — конкретне приміщення (магазин).
def classify(tags: dict[str, str]) -> tuple[str, str, str]:
    """(kind, fill, stroke)"""
    indoor = tags.get("indoor")
    aeroway = tags.get("aeroway")
    if aeroway == "terminal":
        return "building", BUILDING_FILL, BUILDING_STROKE
    if indoor == "area":
        return "room", ROOM_FILL, ROOM_STROKE
    if indoor in {"wall", "corridor", "room"}:
        return "passage", PASSAGE_FILL, HALL_STROKE
    return "hall", HALL_FILL, HALL_STROKE


def levels_of(tags: dict[str, str]) -> list[int]:
    """`level` може бути '1', '1;2', '0;1'. -> [1,2] / [0,1]"""
    raw = tags.get("level")
    if not raw:
        return []
    out: list[int] = []
    for part in str(raw).replace(",", ";").split(";"):
        part = part.strip()
        if part.lstrip("-").isdigit():
            out.append(int(part))
    return out


# --- геометрія ------------------------------------------------------------


def to_m(lat: float, lon: float) -> tuple[float, float]:
    """lat/lon -> локальні метри від центру (y вгору)."""
    x = (lon - LON0) * 111320.0 * math.cos(math.radians(LAT0))
    y = (lat - LAT0) * 111320.0
    return x, y


# --- OSM ------------------------------------------------------------------


def fetch_osm(offline: bool) -> dict[str, Any]:
    if offline:
        if not CACHE.exists():
            raise SystemExit(f"немає кешу {CACHE}; запустіть без --offline")
        with CACHE.open(encoding="utf-8") as f:
            return json.load(f)

    from app.services.overpass import _run

    query = f"""[out:json][timeout:180];
(
  way(around:{RADIUS},{LAT0},{LON0})["indoor"];
  way(around:{RADIUS},{LAT0},{LON0})["aeroway"="terminal"];
  way(around:{RADIUS},{LAT0},{LON0})["aeroway"="gate"];
  node(around:{RADIUS},{LAT0},{LON0})["aeroway"="gate"];
  way(around:{RADIUS},{LAT0},{LON0})["amenity"~"toilets|atm|bureau_de_change|information"];
  way(around:{RADIUS},{LAT0},{LON0})["shop"];
);
out geom tags;"""

    print("Запит до Overpass (може зайняти до хвилини)...")
    data = _run(query)
    els = data.get("elements", [])
    print(f"  отримано елементів: {len(els)}")

    MAP_DIR.mkdir(parents=True, exist_ok=True)
    with CACHE.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print(f"  кеш: {CACHE}")
    return data


# --- побудова -------------------------------------------------------------


def build(scale: float, offline: bool) -> int:
    data = fetch_osm(offline)
    elements = data.get("elements", [])

    # 1. геометрія в метрах + загальні межі
    ways: list[dict[str, Any]] = []
    gates: list[dict[str, Any]] = []
    all_pts: list[tuple[float, float]] = []

    for el in elements:
        tags = el.get("tags", {})
        geom = el.get("geometry")

        if el["type"] == "node" and tags.get("aeroway") == "gate":
            x, y = to_m(el["lat"], el["lon"])
            gates.append({
                "id": f"osm_{el['id']}", "name": tags.get("name") or "",
                "m": (x, y), "levels": levels_of(tags) or [1],
            })
            all_pts.append((x, y))
            continue

        if not geom or len(geom) < 2:
            continue

        pts = [to_m(g["lat"], g["lon"]) for g in geom]
        all_pts.extend(pts)

        if tags.get("aeroway") == "gate":
            cx = sum(p[0] for p in pts) / len(pts)
            cy = sum(p[1] for p in pts) / len(pts)
            gates.append({
                "id": f"osm_w{el['id']}", "name": tags.get("name") or "",
                "m": (cx, cy), "levels": levels_of(tags) or [1],
            })
            continue

        kind, fill, stroke = classify(tags)
        ways.append({
            "id": f"osm_{el['id']}",
            "kind": kind, "fill": fill, "stroke": stroke,
            "levels": levels_of(tags),
            "name": tags.get("name") or tags.get("name:en") or "",
            "tags": tags,
            "pts": pts,
        })

    if not all_pts:
        raise SystemExit("OSM не повернув геометрії")

    min_x = min(p[0] for p in all_pts)
    max_x = max(p[0] for p in all_pts)
    min_y = min(p[1] for p in all_pts)
    max_y = max(p[1] for p in all_pts)

    pad_m = 30.0
    min_x -= pad_m
    min_y -= pad_m
    max_x += pad_m
    max_y += pad_m

    width_px = round((max_x - min_x) * scale)
    height_px = round((max_y - min_y) * scale)

    def px(x: float, y: float) -> tuple[float, float]:
        """метри -> пікселі плану (y перевернуто: північ угорі)."""
        return (x - min_x) * scale, (max_y - y) * scale

    # 2. поверхи
    present = {lvl for w in ways for lvl in w["levels"]}
    present |= {lvl for g in gates for lvl in g["levels"]}
    # контури будівлі без level малюємо на всіх поверхах
    levels = sorted(present) or [1]

    print(f"План: {width_px}x{height_px} px, масштаб {scale} px/m")
    print(f"Область: {max_x - min_x:.0f} x {max_y - min_y:.0f} m")
    print(f"Поверхи: {levels}   контурів: {len(ways)}   гейтів: {len(gates)}")

    MAP_DIR.mkdir(parents=True, exist_ok=True)
    manifest_floors: list[dict[str, Any]] = []

    for level in levels:
        parts: list[str] = [
            f'<rect x="0" y="0" width="{width_px}" height="{height_px}" fill="{BG}"/>'
        ]

        # а) контури будівлі (без level) — підкладка
        for w in ways:
            if w["kind"] != "building":
                continue
            path = " ".join(
                f'{"M" if i == 0 else "L"}{px(*p)[0]:.1f},{px(*p)[1]:.1f}'
                for i, p in enumerate(w["pts"])
            ) + " Z"
            parts.append(
                f'<path d="{path}" fill="{w["fill"]}" stroke="{w["stroke"]}" '
                f'stroke-width="2.5" stroke-linejoin="round"/>'
            )

        # б) приміщення й зали цього поверху
        rooms = [w for w in ways if w["kind"] != "building" and level in w["levels"]]
        # великі — першими, щоб малі малювались поверх
        rooms.sort(key=lambda w: -abs(_area(w["pts"])))
        for w in rooms:
            path = " ".join(
                f'{"M" if i == 0 else "L"}{px(*p)[0]:.1f},{px(*p)[1]:.1f}'
                for i, p in enumerate(w["pts"])
            ) + " Z"
            parts.append(
                f'<path d="{path}" fill="{w["fill"]}" stroke="{w["stroke"]}" '
                f'stroke-width="1.5" stroke-linejoin="round"/>'
            )
            if w["name"] and abs(_area(w["pts"])) * scale * scale > 1200:
                cx = sum(px(*p)[0] for p in w["pts"]) / len(w["pts"])
                cy = sum(px(*p)[1] for p in w["pts"]) / len(w["pts"])
                label = w["name"]
                if len(label) > 22:
                    label = label[:21] + "…"
                parts.append(
                    f'<text x="{cx:.1f}" y="{cy:.1f}" font-family="{FONT}" '
                    f'font-size="13" fill="{LABEL}" text-anchor="middle">'
                    f'{escape(label)}</text>'
                )

        # в) гейти цього поверху
        gates_here = [g for g in gates if level in g["levels"]]
        for g in gates_here:
            x, y = px(*g["m"])
            parts.append(
                f'<circle cx="{x:.1f}" cy="{y:.1f}" r="15" fill="{GATE_FILL}" '
                f'stroke="#FFFFFF" stroke-width="2.5"/>'
            )
            name = g["name"] or g["id"].replace("osm_", "")
            short = name.replace("Gate ", "").strip() or name
            parts.append(
                f'<text x="{x:.1f}" y="{y + 5:.1f}" font-family="{FONT}" '
                f'font-size="12" font-weight="700" fill="{GATE_TEXT}" '
                f'text-anchor="middle">{escape(short[:3])}</text>'
            )

        # г) підпис поверху
        parts.append(
            f'<text x="28" y="{height_px - 34}" font-family="{FONT}" font-size="24" '
            f'font-weight="700" fill="{TITLE}">'
            f'{escape(FLOOR_LABEL.get(level, f"Level {level}"))} · level {level}</text>'
        )
        parts.append(
            f'<text x="28" y="{height_px - 12}" font-family="{FONT}" font-size="12" '
            f'fill="#9AA6B5">BUD · schematic from OpenStreetMap · 1 px ≈ '
            f'{1 / scale:.2f} m</text>'
        )

        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width_px} {height_px}" '
            f'width="{width_px}" height="{height_px}">' + "".join(parts) + "</svg>"
        )
        out = MAP_DIR / f"schematic_{level}.svg"
        out.write_text(svg, encoding="utf-8")

        manifest_floors.append({
            "level": level,
            "label": FLOOR_LABEL.get(level, f"Level {level}"),
            "background": f"/api/map/{AIRPORT}/schematic/{level}.svg",
            "bounds": [0, 0, width_px, height_px],
            "rooms": len(rooms),
            "gates": len(gates_here),
        })
        print(f"  поверх {level}: {out.name}  {len(svg) / 1024:.1f} KB  "
              f"rooms={len(rooms)} gates={len(gates_here)}")

    manifest = {
        "version": 1,
        "airport": AIRPORT,
        "source": "OpenStreetMap (ODbL)",
        "attribution": "© OpenStreetMap contributors",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "projection": {
            "crs": "local-meters",
            "origin": {"lat": LAT0, "lon": LON0},
            "scale_px_per_m": scale,
            "meters_per_pixel": round(1 / scale, 4),
            "plan_width": width_px,
            "plan_height": height_px,
            "bounds_m": {
                "min_x": round(min_x, 1), "max_x": round(max_x, 1),
                "min_y": round(min_y, 1), "max_y": round(max_y, 1),
            },
            "note": "x right, y down; north is up; origin = top-left of plan",
        },
        "floors": manifest_floors,
        "gates": [
            {
                "id": g["id"],
                "name": g["name"],
                "levels": g["levels"],
                "x": round(px(*g["m"])[0], 1),
                "y": round(px(*g["m"])[1], 1),
            }
            for g in gates
        ],
        "legend": [
            {"kind": "building", "fill": BUILDING_FILL, "label": "terminal outline"},
            {"kind": "hall", "fill": HALL_FILL, "label": "hall / concourse"},
            {"kind": "room", "fill": ROOM_FILL, "label": "shop / room"},
            {"kind": "gate", "fill": GATE_FILL, "label": "gate"},
        ],
    }
    (MAP_DIR / "schematic.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Маніфест: {MAP_DIR / 'schematic.json'}")
    return 0


def _area(pts: list[tuple[float, float]]) -> float:
    """Площа шнурівки (знак показує напрямок обходу)."""
    s = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        s += x1 * y2 - x2 * y1
    return s / 2.0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Схема поверхів BUD з OpenStreetMap")
    p.add_argument("--scale", type=float, default=2.0,
                   help="пікселів на метр (типово 2.0)")
    p.add_argument("--offline", action="store_true",
                   help="не ходити в мережу, взяти кеш")
    args = p.parse_args(argv)
    return build(args.scale, args.offline)


if __name__ == "__main__":
    raise SystemExit(main())

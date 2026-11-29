"""build_map.py — схематична карта термінала BUD для фронтенду.

Запуск (з теки backend/):
    ./.venv/bin/python tools/build_map.py
    ./.venv/bin/python tools/build_map.py --out data/map

ЩО ЦЕ РОБИТЬ
------------
Малює схему поверхів у ТОМУ САМОМУ просторі, що вже зафіксований у
`data/nodes.json` (1600x1100, y вниз). Жодних реальних координат і жодного
калібрування: геометрія виводиться з графа проходів, тому схема фізично не
може розійтися з маршрутами.

Джерела правди:
    data/nodes.json   -> вузли (x, y, floor, zone) + meta (plan_width/height)
    data/edges.json   -> коридори, контроль безпеки, паспортний контроль
    data/places.json  -> POI (категорія, назва, x, y, floor)

ВАЖЛИВО ПРО ПОХОДЖЕННЯ (не плутати!):
    Геометрія тут НЕ з OpenStreetMap. Скрипт не робить жодного мережевого
    запиту і не читає places_osm.json. Координати x/y — ручна розмітка
    ("стартовий набір" за словами nodes.json), а я малюю з них схему.
    З OSM у проєкті є лише частина НАЗВ/категорій POI та lat/lon 7 гейтів.
    План НЕ в масштабі: реальний масштаб гуляє 0.03..0.62 м/px при
    заявлених 0.35.

Результат:
    data/map/bud.json         маніфест для фронтенду (projection + floors + features + places)
    data/map/bud_0.svg        поверх 0 (прибуття)
    data/map/bud_1.svg        поверх 1 (відправлення)
    data/map/bud_2.svg        поверх 2 (мезонін)

Формат маніфесту описаний у docs/map.md.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Iterable
from xml.sax.saxutils import escape

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DEFAULT_OUT = DATA_DIR / "map"

AIRPORT = "BUD"

# ---------------------------------------------------------------------------
# Палітра
# ---------------------------------------------------------------------------

BG = "#FBFCFD"
ENVELOPE_FILL = "#FFFFFF"
ENVELOPE_STROKE = "#DFE4EC"

ZONE_FILL = {
    "landside": "#EEF2F8",
    "airside_schengen": "#EAF4EE",
    "airside_non_schengen": "#FBF0E9",
}
ZONE_STROKE = {
    "landside": "#D3DCEA",
    "airside_schengen": "#CDE5D6",
    "airside_non_schengen": "#EDD8C7",
}

CORRIDOR_COLOR = "#CDD5E1"
CONTROL_COLOR = {
    "security": "#D9922E",
    "passport": "#4667B2",
}
CONNECTOR_FILL = "#8A94A6"

CATEGORY_COLOR = {
    "gate": "#2F6FD0",
    "food": "#E0723C",
    "cafe": "#B5763A",
    "shop": "#8957C7",
    "toilet": "#3E8E8C",
    "pharmacy": "#2E9E63",
    "atm": "#6B7A99",
    "info": "#3C8FB0",
    "prm_assist": "#2E9E63",
    "lounge": "#9A6BB5",
    "seating": "#8A94A6",
    "security": "#D9922E",
    "passport": "#4667B2",
    "exit": "#2E9E63",
    "luggage_storage": "#7A8598",
    "medical": "#D64545",
}
DEFAULT_COLOR = "#6B7A99"

FLOOR_LABEL = {
    0: "Arrivals",
    1: "Departures",
    2: "Mezzanine",
}

ZONE_LABEL = {
    "landside": "LAND SIDE",
    "airside_schengen": "AIR SIDE · SCHENGEN",
    "airside_non_schengen": "AIR SIDE · NON-SCHENGEN",
}

# Товщина смуги коридора в пікселях плану (не метри!)
EDGE_WIDTH = {
    "corridor": 44,
    "security": 54,
    "passport": 54,
}

FONT = (
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, "
    "'Helvetica Neue', Arial, sans-serif"
)

# Схематичні області зон — задані ЯВНО, а не через bbox вузлів.
# bbox-и перекриваються (вузли різних зон перемішані по осі Y), тому зони
# розкладені в неперетинні смуги, а кожен вузол/POI перевіряється на
# попадання у свою зону. Якщо хтось додасть вузол поза смугою — білд упаде.
ZONE_REGIONS: dict[int, list[dict[str, Any]]] = {
    0: [
        {"zone": "landside", "box": (470, 800, 1180, 1070)},
    ],
    1: [
        {"zone": "airside_schengen", "box": (270, 130, 1005, 480)},
        {"zone": "airside_non_schengen", "box": (1005, 130, 1450, 480)},
        {"zone": "landside", "box": (250, 480, 1240, 985)},
    ],
    2: [
        {"zone": "airside_schengen", "box": (600, 240, 1010, 520)},
    ],
}


# ---------------------------------------------------------------------------
# Геометрія
# ---------------------------------------------------------------------------

Box = tuple[float, float, float, float]  # x0, y0, x1, y1


def bbox(points: Iterable[tuple[float, float]], pad: float = 0.0) -> Box:
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)


def box_polygon(b: Box) -> list[list[float]]:
    x0, y0, x1, y1 = b
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def rounded_rect(b: Box, r: float) -> str:
    x0, y0, x1, y1 = b
    return (
        f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{x1 - x0:.1f}" '
        f'height="{y1 - y0:.1f}" rx="{r:.1f}" ry="{r:.1f}"'
    )


def fmt(v: float) -> str:
    """Компактний формат числа для SVG (без зайвих нулів)."""
    text = f"{v:.1f}"
    return text[:-2] if text.endswith(".0") else text


def point_in_box(x: float, y: float, box: Box) -> bool:
    return box[0] <= x <= box[2] and box[1] <= y <= box[3]


def _overlaps(a: Box, b: Box, margin: float = 3.0) -> bool:
    return not (
        a[2] + margin < b[0]
        or b[2] + margin < a[0]
        or a[3] + margin < b[1]
        or b[3] + margin < a[1]
    )


def place_label(
    x: float,
    y: float,
    text: str,
    occupied: list[Box],
    *,
    size: float = 14.0,
    color: str = "#4A5568",
) -> str | None:
    """Підпис поруч із точкою без накладання на вже зайняті області.

    Пробуємо праворуч -> ліворуч -> над -> під. Якщо нікуди — підпис не
    малюємо: краще без підпису, ніж каша з тексту (SkyCourt дуже щільний).
    """
    width = len(text) * size * 0.56
    height = size * 1.3
    candidates = [
        (x + 15, y - height / 2),
        (x - 15 - width, y - height / 2),
        (x - width / 2, y - 18 - height),
        (x - width / 2, y + 18),
    ]
    for cx, cy in candidates:
        box = (cx, cy, cx + width, cy + height)
        if not any(_overlaps(box, other) for other in occupied):
            occupied.append(box)
            return (
                f'<text x="{cx:.1f}" y="{cy + height * 0.78:.1f}" '
                f'font-family="{FONT}" font-size="{size:.0f}" '
                f'fill="{color}">{escape(text)}</text>'
            )
    return None


# ---------------------------------------------------------------------------
# Завантаження
# ---------------------------------------------------------------------------


def load_json(name: str) -> dict[str, Any]:
    path = DATA_DIR / name
    if not path.exists():
        raise SystemExit(f"Немає файлу даних: {path}")
    with path.open(encoding="utf-8") as f:
        return json.load(f)


# ---------------------------------------------------------------------------
# Рендер поверху
# ---------------------------------------------------------------------------


def render_floor(
    level: int,
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    places: list[dict[str, Any]],
    plan_w: int,
    plan_h: int,
) -> tuple[str, list[dict[str, Any]]]:
    """Повертає (svg, features) для одного поверху."""
    node_by_id = {n["id"]: n for n in nodes}
    floor_nodes = [n for n in nodes if n.get("floor") == level]
    floor_places = [p for p in places if p.get("floor") == level]

    if not floor_nodes and not floor_places:
        return "", []

    features: list[dict[str, Any]] = []
    parts: list[str] = []

    # --- 1. фон і зовнішній контур -------------------------------------
    parts.append(
        f'<rect x="0" y="0" width="{plan_w}" height="{plan_h}" fill="{BG}"/>'
    )

    all_points = [(n["x"], n["y"]) for n in floor_nodes]
    all_points += [(p["x"], p["y"]) for p in floor_places]
    envelope = bbox(all_points, pad=110)
    # не виходимо за полотно плану
    envelope = (
        max(0.0, envelope[0]),
        max(0.0, envelope[1]),
        min(float(plan_w), envelope[2]),
        min(float(plan_h), envelope[3]),
    )
    parts.append(
        rounded_rect(envelope, 46)
        + f' fill="{ENVELOPE_FILL}" stroke="{ENVELOPE_STROKE}" stroke-width="3"/>'
    )

    # --- 2. зони (явні неперетинні смуги + валідація) --------------------
    regions = ZONE_REGIONS.get(level, [])
    known_zones = {r["zone"] for r in regions}
    violations: list[str] = []
    for n in floor_nodes:
        zone = n.get("zone", "landside")
        if zone not in known_zones:
            violations.append(f"вузол {n['id']} має зону '{zone}', якої немає в ZONE_REGIONS[{level}]")
            continue
        region = next(r for r in regions if r["zone"] == zone)
        if not point_in_box(n["x"], n["y"], region["box"]):
            violations.append(
                f"вузол {n['id']} ({n['x']},{n['y']}) випадає зі смуги {zone} {region['box']}"
            )
    for p in floor_places:
        zone = p.get("zone", "landside")
        if zone not in known_zones:
            violations.append(f"POI {p['id']} має зону '{zone}', якої немає в ZONE_REGIONS[{level}]")
            continue
        region = next(r for r in regions if r["zone"] == zone)
        if not point_in_box(p["x"], p["y"], region["box"]):
            violations.append(
                f"POI {p['id']} ({p['x']},{p['y']}) випадає зі смуги {zone} {region['box']}"
            )
    if violations:
        raise SystemExit(
            f"Поверх {level}: геометрія зон неузгоджена з даними:\n  "
            + "\n  ".join(violations)
        )

    for region in regions:
        zone = region["zone"]
        zb = region["box"]
        fill = ZONE_FILL.get(zone, "#F2F4F7")
        stroke = ZONE_STROKE.get(zone, "#E1E6EE")
        parts.append(
            rounded_rect(zb, 30)
            + f' fill="{fill}" stroke="{stroke}" stroke-width="2"/>'
        )
        features.append(
            {
                "id": f"zone_{level}_{zone}",
                "kind": "zone_area",
                "level": level,
                "zone": zone,
                "polygon": box_polygon(zb),
            }
        )
        parts.append(
            f'<text x="{zb[0] + 18:.1f}" y="{zb[1] + 27:.1f}" font-family="{FONT}" '
            f'font-size="15" font-weight="700" letter-spacing="1.4" '
            f'fill="{stroke}">{escape(ZONE_LABEL.get(zone, zone.upper()))}</text>'
        )

    occupied: list[Box] = []

    # --- 3. коридори ----------------------------------------------------
    for edge in edges:
        a = node_by_id.get(edge.get("from"))
        b = node_by_id.get(edge.get("to"))
        if not a or not b:
            continue
        if a.get("floor") != level or b.get("floor") != level:
            continue  # перехід між поверхами — малюємо маркером, не лінією
        kind = edge.get("type", "corridor")
        width = EDGE_WIDTH.get(kind, 34)
        color = CONTROL_COLOR.get(kind, CORRIDOR_COLOR)
        parts.append(
            f'<line x1="{fmt(a["x"])}" y1="{fmt(a["y"])}" '
            f'x2="{fmt(b["x"])}" y2="{fmt(b["y"])}" '
            f'stroke="{color}" stroke-width="{width}" stroke-linecap="round"/>'
        )
        features.append(
            {
                "id": f"edge_{a['id']}_{b['id']}",
                "kind": "control" if kind in CONTROL_COLOR else "corridor",
                "level": level,
                "type": kind,
                "width": width,
                "polyline": [[a["x"], a["y"]], [b["x"], b["y"]]],
                "accessible": edge.get("accessible", True),
                "meters": edge.get("meters", 0),
            }
        )

    # --- 4. вертикальні зв'язки (ліфт / ескалатор / сходи) --------------
    connectors: dict[str, str] = {}
    for edge in edges:
        a = node_by_id.get(edge.get("from"))
        b = node_by_id.get(edge.get("to"))
        if not a or not b:
            continue
        if not edge.get("floor_change"):
            continue
        if a.get("floor") == level:
            connectors[a["id"]] = edge.get("type", "lift")
        if b.get("floor") == level:
            connectors[b["id"]] = edge.get("type", "lift")

    for node_id, kind in connectors.items():
        node = node_by_id[node_id]
        x, y = node["x"], node["y"]
        parts.append(
            f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="21" fill="{CONNECTOR_FILL}"/>'
        )
        glyph = {"lift": "L", "escalator": "E", "stairs": "S"}.get(kind, "V")
        parts.append(
            f'<text x="{fmt(x)}" y="{fmt(y + 6)}" font-family="{FONT}" font-size="20" '
            f'font-weight="700" fill="#FFFFFF" text-anchor="middle">{glyph}</text>'
        )
        occupied.append((x - 21, y - 21, x + 21, y + 21))
        features.append(
            {
                "id": f"connector_{node_id}",
                "kind": "connector",
                "level": level,
                "connector": kind,
                "point": [x, y],
                "label": node.get("label", kind),
            }
        )

    # --- 5. POI ---------------------------------------------------------
    # Гейти — першими (вони найважливіші й мають фіксовані бейджі).
    ordered = sorted(floor_places, key=lambda p: 0 if p.get("category") == "gate" else 1)

    for place in ordered:
        x, y = float(place["x"]), float(place["y"])
        category = place.get("category", "")
        color = CATEGORY_COLOR.get(category, DEFAULT_COLOR)
        name = place.get("name", place["id"])

        if category == "gate":
            w, h = 62, 26
            parts.append(
                f'<rect x="{x - w / 2:.1f}" y="{y - h / 2:.1f}" width="{w}" height="{h}" '
                f'rx="8" ry="8" fill="{color}"/>'
            )
            short = name.replace("Gate ", "").strip() or name
            parts.append(
                f'<text x="{fmt(x)}" y="{fmt(y + 6)}" font-family="{FONT}" font-size="16" '
                f'font-weight="700" fill="#FFFFFF" text-anchor="middle">'
                f"{escape(short)}</text>"
            )
            occupied.append((x - w / 2, y - h / 2, x + w / 2, y + h / 2))
            features.append(
                {
                    "id": place["id"],
                    "kind": "gate",
                    "level": level,
                    "place_id": place["id"],
                    "rect": [x - w / 2, y - h / 2, w, h],
                    "name": name,
                    "zone": place.get("zone"),
                }
            )
            continue

        parts.append(
            f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="10" fill="#FFFFFF"/>'
        )
        parts.append(f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="7.5" fill="{color}"/>')
        occupied.append((x - 10, y - 10, x + 10, y + 10))

        label = place_label(x, y, name, occupied)
        if label:
            parts.append(label)

        features.append(
            {
                "id": place["id"],
                "kind": "place",
                "level": level,
                "place_id": place["id"],
                "category": category,
                "point": [x, y],
                "name": name,
                "zone": place.get("zone"),
            }
        )

    # --- 6. заголовок поверху -------------------------------------------
    parts.append(
        f'<text x="40" y="{plan_h - 40}" font-family="{FONT}" font-size="26" '
        f'font-weight="700" fill="#2D3748">{escape(FLOOR_LABEL.get(level, f"Level {level}"))}</text>'
    )
    parts.append(
        f'<text x="40" y="{plan_h - 12}" font-family="{FONT}" font-size="13" '
        f'fill="#A0AEC0">BUD · schematic · not to scale</text>'
    )

    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {plan_w} {plan_h}" '
        f'width="{plan_w}" height="{plan_h}">'
        + "".join(parts)
        + "</svg>"
    )
    return svg, features


# ---------------------------------------------------------------------------
# Маніфест
# ---------------------------------------------------------------------------


def build_manifest(
    nodes: list[dict[str, Any]],
    places: list[dict[str, Any]],
    features: list[dict[str, Any]],
    meta: dict[str, Any],
    levels: list[int],
) -> dict[str, Any]:
    plan_w = int(meta.get("plan_width", 1600))
    plan_h = int(meta.get("plan_height", 1100))

    # реальна карта (супутник/вулиці), якщо її вже завантажено
    basemap: dict[str, Any] | None = None
    basemap_meta_path = DEFAULT_OUT / "basemap.json"
    if basemap_meta_path.exists():
        with basemap_meta_path.open(encoding="utf-8") as f:
            raw = json.load(f)
        basemap = {
            "url": f"/api/map/{AIRPORT}/basemap.{raw['image'].rsplit('.', 1)[-1]}",
            "meta_url": f"/api/map/{AIRPORT}/basemap.json",
            "provider": raw.get("provider"),
            "attribution": raw.get("attribution"),
            "bbox": raw.get("bbox"),
            "width_px": raw.get("width_px"),
            "height_px": raw.get("height_px"),
            "meters_per_pixel": raw.get("meters_per_pixel"),
            "zoom": raw.get("zoom"),
            "geo_to_px": (
                "x = (lon - bbox.west) / (bbox.east - bbox.west) * width_px; "
                "y = (bbox.north - lat) / (bbox.north - bbox.south) * height_px"
            ),
        }

    floors = []
    for level in levels:
        count_places = sum(1 for p in places if p.get("floor") == level)
        count_nodes = sum(1 for n in nodes if n.get("floor") == level)
        floors.append(
            {
                "level": level,
                "label": FLOOR_LABEL.get(level, f"Level {level}"),
                "background": f"/api/map/{AIRPORT}/{level}.svg",
                "bounds": [0, 0, plan_w, plan_h],
                "places": count_places,
                "nodes": count_nodes,
            }
        )

    return {
        "version": 1,
        "airport": AIRPORT,
        "attribution": (
            "Schematic drawing by BUD Buddy — geometry hand-placed, not surveyed, "
            "not to scale. POI names partly © OpenStreetMap contributors."
        ),
        "projection": {
            "crs": "schematic-pixels",
            "plan_width": plan_w,
            "plan_height": plan_h,
            "meters_per_pixel": meta.get("meters_per_pixel", 0.35),
            "origin": "top-left corner of the plan, x right, y down",
            "note": meta.get("note", ""),
        },
        "floors": floors,
        "basemap": basemap,
        "features": features,
        "places": places,
        "nodes": [
            {
                "id": n["id"],
                "x": n["x"],
                "y": n["y"],
                "floor": n["floor"],
                "zone": n.get("zone"),
                "label": n.get("label"),
            }
            for n in nodes
        ],
        "legend": [
            {"category": cat, "color": color}
            for cat, color in sorted(CATEGORY_COLOR.items())
        ] + [
            {"category": "corridor", "color": CORRIDOR_COLOR},
            {"category": "security", "color": CONTROL_COLOR["security"]},
            {"category": "passport_control", "color": CONTROL_COLOR["passport"]},
            {"category": "vertical_connector", "color": CONNECTOR_FILL},
        ],
    }


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Схематична карта BUD для фронтенду")
    parser.add_argument(
        "--out",
        default=str(DEFAULT_OUT),
        help=f"тека для результату (типово {DEFAULT_OUT})",
    )
    args = parser.parse_args(argv)

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    nodes_doc = load_json("nodes.json")
    nodes = nodes_doc.get("nodes", [])
    meta = nodes_doc.get("meta", {})
    edges = load_json("edges.json").get("edges", [])
    places = load_json("places.json").get("places", [])

    plan_w = int(meta.get("plan_width", 1600))
    plan_h = int(meta.get("plan_height", 1100))

    levels = sorted({*[n["floor"] for n in nodes], *[p.get("floor", 1) for p in places]})

    all_features: list[dict[str, Any]] = []
    print(f"План {plan_w}x{plan_h}, поверхів: {levels}")
    print(f"Джерела: nodes={len(nodes)} edges={len(edges)} places={len(places)}")

    for level in levels:
        svg, features = render_floor(level, nodes, edges, places, plan_w, plan_h)
        if not svg:
            print(f"  поверх {level}: пропущено (немає даних)")
            continue
        path = out_dir / f"bud_{level}.svg"
        path.write_text(svg, encoding="utf-8")
        all_features.extend(features)
        print(
            f"  поверх {level}: {path.name}  {len(svg) / 1024:.1f} KB  "
            f"features={len(features)}"
        )

    manifest = build_manifest(nodes, places, all_features, meta, levels)
    manifest_path = out_dir / "bud.json"
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Маніфест: {manifest_path}  {len(json.dumps(manifest)) / 1024:.1f} KB")
    print(f"Всього features: {len(all_features)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

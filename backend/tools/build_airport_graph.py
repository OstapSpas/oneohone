"""tools/build_airport_graph.py — пакет аеропорту з OSM: граф, поверхи, план.

Запуск (з теки backend/):
    ./.venv/bin/python tools/build_airport_graph.py BUD
    ./.venv/bin/python tools/build_airport_graph.py BUD --scale 2.0

ВХІД (створює tools/fetch_osm.py):
    data/airports/BUD/building.geojson
    data/airports/BUD/indoor.geojson
    data/airports/BUD/osm_pois.json
    data/airports/BUD/osm_graph_raw.json

ВИХІД:
    data/airports/BUD/config.json      центри, поверхи, кути плану, zoom
    data/airports/BUD/nodes.json        вузли графа: lat, lon, x, y, floor, type, zone
    data/airports/BUD/edges.json        ребра: a, b, type, meters, accessible
    data/airports/BUD/places.json       заклади/гейти: lat, lon, x, y, floor, zone, node_id
    data/airports/BUD/signs.json        (порожньо; потім: python tools/build_signs_osm.py IATA)
    data/airports/BUD/plan_L{0,1,2}.png растровий план поверху для MapLibre
    data/airports/BUD/meta.json         звіт про побудову + атрибуція

ЯК БУДУЄТЬСЯ ГРАФ
-----------------
1. Кожна indoor-лінія (footway/corridor/steps з `level`) стає ланцюгом вузлів.
2. Вершини різних ліній, що лежать ближче за `--snap` метрів на одному
   поверсі, склеюються в один вузол — так лінії утворюють зв'язний граф.
3. `highway=steps` з `level="0;1"` розривається навпіл: половина на
   нижньому поверсі, половина на верхньому, між ними ребро `stairs`.
4. Вузли `highway=elevator` з `level="0;1;2"` дублюються на кожен поверх,
   між копіями — ребро `elevator`.

ЧЕСНО ПРО ЗОНИ (v1)
-------------------
`zone` виводиться евристикою, а не розміткою:
    зовнішня стежка            -> landside
    точка всередині «2B»       -> airside_non_schengen
    поверх 0                   -> landside
    поверх 1, 2                -> airside_schengen
Маршрутизація **не** блокує перетин зон у v1 (у OSM немає вузлів
контролю безпеки). Щоб увімкнути — розмітьте `security`/`passport`
вузли в редакторі й виставте `zones_enforced: true` у config.json.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import AIRPORTS_DIR, STATIC_DIR  # noqa: E402

FLOOR_NAMES = {
    -1: "Ground · outdoor paths",
    0: "Arrivals · Érkezés",
    1: "Departures · Indulás",
    2: "Mezzanine · SkyCourt",
}

# Зовнішні стежки (без `level`) збираємо на окремий рівень, щоб не розтягувати
# план термінала на кілометр.
OUTDOOR_FLOOR = -1

# географічна проєкція (локальні метри від референсної точки пакета)
M_PER_DEG_LAT = 111_320.0

WALK_MPS = 1.2
WHEELCHAIR_MPS = 0.9
STAIRS_PENALTY_M = 20.0
ELEVATOR_COST_M = 25.0


# --------------------------------------------------------------------------- #
#  дрібні утиліти
# --------------------------------------------------------------------------- #
def load(path: Path, default: Any = None) -> Any:
    if not path.exists():
        if default is not None:
            return default
        raise SystemExit(f"немає файлу {path}; спершу: tools/fetch_osm.py")
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def rings_of(geometry: dict[str, Any]) -> list[list[list[float]]]:
    """Дістати всі кільця [[lon,lat],...] з Polygon чи MultiPolygon."""
    coords = geometry.get("coordinates") or []
    if geometry.get("type") == "MultiPolygon":
        return [ring for polygon in coords for ring in polygon]
    if coords and isinstance(coords[0], list) and coords[0] and isinstance(coords[0][0], list):
        # Polygon, у якому coordinates — список кілець
        return coords
    return [coords] if coords else []


def levels_of(raw: str | None) -> list[int]:
    """'1' -> [1];  '0;1' -> [0,1];  None -> []"""
    if not raw:
        return []
    out: list[int] = []
    for part in str(raw).replace(",", ";").split(";"):
        part = part.strip()
        if part.lstrip("-").isdigit():
            out.append(int(part))
    return out


def point_in_poly(x: float, y: float, poly: list[tuple[float, float]]) -> bool:
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


class Projection:
    """lat/lon <-> локальні метри <-> пікселі плану."""

    def __init__(self, lat0: float, lon0: float, scale_px_per_m: float):
        self.lat0 = lat0
        self.lon0 = lon0
        self.kx = M_PER_DEG_LAT * math.cos(math.radians(lat0))
        self.scale = scale_px_per_m
        self.min_x = self.min_y = 0.0
        self.max_x = self.max_y = 0.0

    def to_m(self, lat: float, lon: float) -> tuple[float, float]:
        return (lon - self.lon0) * self.kx, (lat - self.lat0) * M_PER_DEG_LAT

    def to_latlon(self, x: float, y: float) -> tuple[float, float]:
        return self.lat0 + y / M_PER_DEG_LAT, self.lon0 + x / self.kx

    def fit(self, points: list[tuple[float, float]], pad_m: float = 25.0) -> None:
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        self.min_x, self.max_x = min(xs) - pad_m, max(xs) + pad_m
        self.min_y, self.max_y = min(ys) - pad_m, max(ys) + pad_m

    def to_px(self, x: float, y: float) -> tuple[float, float]:
        """Пікселі плану: y вниз, північ угорі."""
        return (x - self.min_x) * self.scale, (self.max_y - y) * self.scale

    @property
    def width_px(self) -> int:
        return round((self.max_x - self.min_x) * self.scale)

    @property
    def height_px(self) -> int:
        return round((self.max_y - self.min_y) * self.scale)

    def corners_lonlat(self) -> list[list[float]]:
        """Кути для MapLibre image source: TL, TR, BR, BL — кожен [lon, lat]."""
        tl = self.to_latlon(self.min_x, self.max_y)
        tr = self.to_latlon(self.max_x, self.max_y)
        br = self.to_latlon(self.max_x, self.min_y)
        bl = self.to_latlon(self.min_x, self.min_y)
        return [[tl[1], tl[0]], [tr[1], tr[0]], [br[1], br[0]], [bl[1], bl[0]]]


# --------------------------------------------------------------------------- #
#  геометрія OSM -> граф
# --------------------------------------------------------------------------- #
class GraphBuilder:
    def __init__(self, proj: Projection, snap_m: float = 2.0):
        self.proj = proj
        self.snap = snap_m
        self.nodes: dict[str, dict[str, Any]] = {}
        self.edges: list[dict[str, Any]] = []
        self._cells: dict[tuple[int, int, int], str] = {}
        self._edge_keys: set[tuple[str, str]] = set()

    # -- пошук/створення вузла зі склейкою -------------------------------
    def _cell(self, x: float, y: float, level: int) -> tuple[int, int, int]:
        step = max(self.snap, 0.5)
        return (int(x // step), int(y // step), level)

    def _find_near(self, x: float, y: float, level: int) -> str | None:
        cx, cy, _ = self._cell(x, y, level)
        best, best_d = None, self.snap
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                nid = self._cells.get((cx + dx, cy + dy, level))
                if not nid:
                    continue
                n = self.nodes[nid]
                d = math.hypot(n["_mx"] - x, n["_my"] - y)
                if d <= best_d:
                    best, best_d = nid, d
        return best

    def node_at(
        self,
        lat: float,
        lon: float,
        level: int,
        ntype: str = "corridor",
        *,
        outdoor: bool = False,
        label: str | None = None,
        accessible: bool = True,
    ) -> str:
        x, y = self.proj.to_m(lat, lon)
        existing = self._find_near(x, y, level)
        if existing:
            n = self.nodes[existing]
            # підвищуємо «важливість» типу
            if n["type"] == "corridor" and ntype != "corridor":
                n["type"] = ntype
            if label and not n.get("label"):
                n["label"] = label
            if outdoor:
                n["outdoor"] = True
            return existing

        nid = f"n{len(self.nodes) + 1:04d}"
        px, py = self.proj.to_px(x, y)
        self.nodes[nid] = {
            "id": nid,
            "lat": round(lat, 7),
            "lon": round(lon, 7),
            "x": round(px, 1),
            "y": round(py, 1),
            "floor": level,
            "type": ntype,
            "zone": "landside",
            "_mx": x,
            "_my": y,
            **({"outdoor": True} if outdoor else {}),
            **({"label": label} if label else {}),
            **({"accessible": False} if not accessible else {}),
        }
        self._cells[self._cell(x, y, level)] = nid
        return nid

    # -- ребра -------------------------------------------------------------
    def connect(
        self,
        a: str,
        b: str,
        etype: str = "walk",
        meters: float | None = None,
        accessible: bool | None = None,
    ) -> None:
        if a == b:
            return
        key = (a, b) if a < b else (b, a)
        if key in self._edge_keys:
            return
        self._edge_keys.add(key)

        if meters is None:
            na, nb = self.nodes[a], self.nodes[b]
            meters = math.hypot(na["_mx"] - nb["_mx"], na["_my"] - nb["_my"])
        if accessible is None:
            accessible = etype not in {"stairs"}

        self.edges.append(
            {
                "a": a,
                "b": b,
                "type": etype,
                "meters": round(float(meters), 1),
                "accessible": bool(accessible),
                "floor_change": self.nodes[a]["floor"] != self.nodes[b]["floor"],
            }
        )

    # -- лінія OSM ---------------------------------------------------------
    def add_way(self, way: dict[str, Any]) -> None:
        geom = way.get("geometry") or []
        if len(geom) < 2:
            return

        # geometry може бути [{"lat":..,"lon":..}] (з fetch_osm) або [[lat,lon]]
        pts: list[tuple[float, float]] = []
        for p in geom:
            if isinstance(p, dict):
                pts.append((float(p["lat"]), float(p["lon"])))
            else:
                pts.append((float(p[0]), float(p[1])))
        geom = pts

        lvls = levels_of(way.get("level"))
        highway = way.get("highway") or ""
        name = way.get("name")

        if highway == "elevator":
            lat = sum(p[0] for p in geom) / len(geom)
            lon = sum(p[1] for p in geom) / len(geom)
            self.add_elevator(lat, lon, lvls)
            return

        if not lvls:
            # без `level` — зовнішня стежка: окремий рівень, щоб не псувати план
            lvls = [OUTDOOR_FLOOR]
            outdoor = True
        else:
            outdoor = False

        is_steps = highway == "steps"
        bridges = len(lvls) > 1

        # куди який індекс вершини: [0..n] -> level
        n = len(geom)

        def level_at(i: int) -> int:
            if not bridges:
                return lvls[0]
            # перша половина — нижній поверх, друга — верхній
            return lvls[0] if i < n / 2 else lvls[-1]

        ids: list[str] = []
        for i, (lat, lon) in enumerate(geom):
            lvl = level_at(i)
            ntype = "corridor"
            if is_steps:
                ntype = "stairs"
            elif outdoor and lvls[0] == 0:
                ntype = "path"
            ids.append(
                self.node_at(
                    lat,
                    lon,
                    lvl,
                    ntype,
                    outdoor=outdoor,
                    label=name,
                    accessible=not is_steps,
                )
            )
        for i in range(len(ids) - 1):
            a, b = ids[i], ids[i + 1]
            if self.nodes[a]["floor"] == self.nodes[b]["floor"]:
                self.connect(a, b, "stairs" if is_steps else "walk")
            else:
                # перехід між поверхами
                self.connect(a, b, "stairs", meters=STAIRS_PENALTY_M)

    def _add_elevator_way(self, geom: list[Any], lvls: list[int]) -> None:
        lat = sum(p["lat"] for p in geom) / len(geom)
        lon = sum(p["lon"] for p in geom) / len(geom)
        self.add_elevator(lat, lon, lvls)

    def add_elevator(self, lat: float, lon: float, lvls: list[int]) -> None:
        if not lvls:
            return
        ids = [
            self.node_at(lat, lon, lvl, "elevator", label="Elevator") for lvl in sorted(set(lvls))
        ]
        for i in range(len(ids) - 1):
            self.connect(ids[i], ids[i + 1], "elevator", meters=ELEVATOR_COST_M)


# --------------------------------------------------------------------------- #
#  зшивання компонентів
# --------------------------------------------------------------------------- #
def stitch_components(
    gb: "GraphBuilder",
    max_gap_m: float = 60.0,
    accessible_only: bool = False,
) -> int:
    """З'єднати розірвані частини графа найкоротшими мостами.

    OSM малює indoor-коридори окремими лініями, які не завжди стикаються
    вершинами. Без цього кроку граф розпадається на десятки компонент і
    маршрут між терміналом A і B просто не існує.

    Кожне добудоване ребро позначається `inferred: true`, щоб було видно,
    що це не дані OSM, а наше припущення. Мости довші за `max_gap_m`
    не створюються — краще лишити компоненту окремою, ніж протягнути
    коридор крізь стіну.

    `accessible_only=True` — другий прохід: зшиваємо те, що лишилось
    доступним після виключення сходів. Мости тільки в межах одного
    поверху (`walk`), бо ліфт доступний лише там, де він є в OSM.
    """
    import networkx as nx

    g = nx.Graph()
    for nid in gb.nodes:
        g.add_node(nid)
    for e in gb.edges:
        if accessible_only and not e.get("accessible", True):
            continue
        g.add_edge(e["a"], e["b"])

    bridges = 0
    while True:
        comps = list(nx.connected_components(g))
        if len(comps) <= 1:
            break

        # найбільша компонента — "материк", до неї приєднуємо решту
        comps.sort(key=len, reverse=True)
        main = comps[0]
        best: tuple[float, str, str] | None = None

        for comp in comps[1:]:
            for a in comp:
                na = gb.nodes[a]
                for b in main:
                    nb = gb.nodes[b]
                    if na["floor"] != nb["floor"]:
                        continue
                    d = math.hypot(na["_mx"] - nb["_mx"], na["_my"] - nb["_my"])
                    if d > max_gap_m:
                        continue
                    if best is None or d < best[0]:
                        best = (d, a, b)

        if best is None and not accessible_only:
            # на тому ж поверсі не дістали — пробуємо через ліфт
            for comp in comps[1:]:
                for a in comp:
                    na = gb.nodes[a]
                    for b in main:
                        nb = gb.nodes[b]
                        d = math.hypot(na["_mx"] - nb["_mx"], na["_my"] - nb["_my"])
                        if d > max_gap_m * 3:
                            continue
                        if best is None or d < best[0]:
                            best = (d, a, b)

        if best is None:
            break  # далі не зшити — лишаємо як є

        dist, a, b = best
        etype = "walk" if gb.nodes[a]["floor"] == gb.nodes[b]["floor"] else "elevator"
        gb.connect(a, b, etype, meters=dist)
        gb.edges[-1]["inferred"] = True
        g.add_edge(a, b)
        bridges += 1

    return bridges


# --------------------------------------------------------------------------- #
#  зони
# --------------------------------------------------------------------------- #
def assign_zones(
    nodes: dict[str, dict[str, Any]],
    non_schengen_polys: list[list[tuple[float, float]]],
) -> dict[str, int]:
    """Евристика: див. docstring модуля."""
    stats: dict[str, int] = defaultdict(int)
    for n in nodes.values():
        if n.get("outdoor"):
            zone = "landside"
        elif any(point_in_poly(n["_mx"], n["_my"], poly) for poly in non_schengen_polys):
            zone = "airside_non_schengen"
        elif n["floor"] <= 0:
            zone = "landside"
        else:
            zone = "airside_schengen"
        n["zone"] = zone
        stats[zone] += 1
    return dict(stats)


# --------------------------------------------------------------------------- #
#  план PNG (Pillow)
# --------------------------------------------------------------------------- #
def render_plan(
    out_path: Path,
    proj: Projection,
    floor: int,
    buildings: list[list[tuple[float, float]]],
    rooms: list[tuple[list[tuple[float, float]], str, str | None]],
    corridors: list[list[tuple[float, float]]],
    gates: list[tuple[float, float, str]],
    title: str,
) -> None:
    from PIL import Image, ImageDraw, ImageFont

    W, H = proj.width_px, proj.height_px
    img = Image.new("RGB", (W, H), "#F7F9FC")
    d = ImageDraw.Draw(img)

    def poly_px(poly: list[tuple[float, float]]) -> list[tuple[float, float]]:
        return [proj.to_px(x, y) for x, y in poly]

    for poly in buildings:
        d.polygon(poly_px(poly), fill="#FFFFFF", outline="#C3CCDB")

    for poly, kind, _name in rooms:
        fill, outline = {
            "hall": ("#E6EDF8", "#B6C4DA"),
            "room": ("#F1ECF8", "#C8B9D8"),
            "passage": ("#E3F0E8", "#AFC9B8"),
        }.get(kind, ("#E6EDF8", "#B6C4DA"))
        d.polygon(poly_px(poly), fill=fill, outline=outline)

    for line in corridors:
        d.line(poly_px(line), fill="#C9D6E8", width=3)

    r = 9
    for gx, gy, ref in gates:
        px, py = proj.to_px(gx, gy)
        d.ellipse([px - r, py - r, px + r, py + r], fill="#2F6FD0", outline="#FFFFFF", width=2)
        if ref:
            d.text((px + r + 3, py - 6), ref, fill="#2F6FD0")

    try:
        big = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 26)
        small = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 13)
    except OSError:
        big = ImageFont.load_default()
        small = ImageFont.load_default()

    d.text((24, H - 62), title, font=big, fill="#2D3748")
    d.text(
        (24, H - 30),
        "© OpenStreetMap contributors · schematic, not to survey scale",
        font=small,
        fill="#8F9AA9",
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, optimize=True)


# --------------------------------------------------------------------------- #
#  побудова пакета
# --------------------------------------------------------------------------- #
# назва/пояс пакета: для BUD — як було; для інших — з airports.json і --timezone
KNOWN_TIMEZONES = {"BUD": "Europe/Budapest", "MAD": "Europe/Madrid", "LIS": "Europe/Lisbon",
                   "BCN": "Europe/Madrid", "CDG": "Europe/Paris", "LTN": "Europe/London"}


def _airport_meta(iata: str, timezone: str | None) -> tuple[str, str]:
    import json as _json

    from app.config import DATA_DIR

    airports = _json.loads((DATA_DIR / "airports.json").read_text(encoding="utf-8")).get("airports", {})
    name = "Budapest Ferenc Liszt International Airport" if iata == "BUD" else \
        (airports.get(iata) or {}).get("name") or iata
    return name, timezone or KNOWN_TIMEZONES.get(iata, "UTC")


def build(iata: str, scale: float, snap: float, make_png: bool, staple_gap: float = 60.0,
          timezone: str | None = None) -> int:
    iata = iata.upper()
    pkg = AIRPORTS_DIR / iata
    if not pkg.exists():
        raise SystemExit(f"немає пакета {pkg}; спершу tools/fetch_osm.py {iata}")

    building = load(pkg / "building.geojson")
    indoor = load(pkg / "indoor.geojson")
    pois = load(pkg / "osm_pois.json")
    raw = load(pkg / "osm_graph_raw.json")

    poi_items = pois.get("items", pois) if isinstance(pois, dict) else pois

    # ---- референсна точка: центр полігонів будівлі ---------------------
    all_coords: list[tuple[float, float]] = []
    for f in building.get("features", []):
        for ring in rings_of(f["geometry"]):
            for c in ring:
                all_coords.append((c[1], c[0]))
    if not all_coords:
        raise SystemExit("building.geojson порожній")

    lat0 = sum(c[0] for c in all_coords) / len(all_coords)
    lon0 = sum(c[1] for c in all_coords) / len(all_coords)
    proj = Projection(lat0, lon0, scale)

    # ---- всі точки для меж плану ---------------------------------------
    # межі плану — ТІЛЬКИ будівля + приміщення + гейти; зовнішні стежки
    # живуть на окремому рівні й не розтягують термінал.
    geo_pts: list[tuple[float, float]] = [proj.to_m(lat, lon) for lat, lon in all_coords]
    for f in indoor.get("features", []):
        for ring in f["geometry"]["coordinates"]:
            for lon, lat in ring:
                geo_pts.append(proj.to_m(lat, lon))
    for p in poi_items:
        geo_pts.append(proj.to_m(p["lat"], p["lon"]))

    proj.fit(geo_pts, pad_m=15.0)

    # ---- полігони «2B» = не-Шенген -------------------------------------
    non_schengen_polys: list[list[tuple[float, float]]] = []
    for f in building.get("features", []):
        name = (f["properties"].get("name") or "").lower()
        if "2b" not in name:
            continue
        for ring in rings_of(f["geometry"]):
            non_schengen_polys.append([proj.to_m(lat, lon) for lon, lat in ring])

    # ---- граф -----------------------------------------------------------
    gb = GraphBuilder(proj, snap_m=snap)
    for node in raw.get("nodes", []):
        if node.get("highway") != "elevator":
            continue
        lvls = levels_of(node.get("level"))
        if lvls:
            gb.add_elevator(node["lat"], node["lon"], lvls)

    for way in raw.get("ways", []):
        geom = way.get("geometry") or []
        gb.add_way(
            {
                "geometry": [{"lat": p[0], "lon": p[1]} for p in geom],
                "level": way.get("levels") or way.get("level"),
                "highway": way.get("highway"),
                "indoor": way.get("indoor"),
                "name": way.get("name"),
            }
        )

    zone_stats = assign_zones(gb.nodes, non_schengen_polys)
    bridge_count = stitch_components(gb, max_gap_m=staple_gap)
    # другий прохід: доступний підграф не має права розсипатись на 19 шматків
    bridge_acc = stitch_components(gb, max_gap_m=staple_gap, accessible_only=True)

    # ---- гейти (з OSM POI) ---------------------------------------------
    gate_pts: list[tuple[float, float, str]] = []
    gates_by_floor: dict[int, list[tuple[float, float, str]]] = defaultdict(list)
    for p in poi_items:
        if p["category"] != "gate":
            continue
        lvls = levels_of(p.get("level")) or [1]
        x, y = proj.to_m(p["lat"], p["lon"])
        gate_pts.append((x, y, p.get("ref") or p["name"]))
        for lvl in lvls:
            gates_by_floor[lvl].append((x, y, p.get("ref") or p["name"]))

    # ---- places ---------------------------------------------------------
    by_floor: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for n in gb.nodes.values():
        by_floor[n["floor"]].append(n)

    places: list[dict[str, Any]] = []
    floor_sources: dict[str, int] = defaultdict(int)
    all_nodes = list(gb.nodes.values())

    for p in poi_items:
        lvls = levels_of(p.get("level"))
        x, y = proj.to_m(p["lat"], p["lon"])

        if lvls:
            floor = lvls[0]
            floor_source = "osm-level"
        else:
            # без `level` — беремо поверх найближчого вузла, а не вгадуємо
            cand = min(
                all_nodes,
                key=lambda n: (n["_mx"] - x) ** 2 + (n["_my"] - y) ** 2,
                default=None,
            )
            floor = cand["floor"] if cand else 0
            floor_source = "nearest-node" if cand else "default"

        cands = by_floor.get(floor) or []
        node_id = None
        if cands:
            nearest = min(cands, key=lambda n: (n["_mx"] - x) ** 2 + (n["_my"] - y) ** 2)
            node_id = nearest["id"]
        px, py = proj.to_px(x, y)
        # зона місця = зона найближчого вузла
        zone = "landside"
        if node_id:
            zone = gb.nodes[node_id]["zone"]
        elif any(point_in_poly(x, y, poly) for poly in non_schengen_polys):
            zone = "airside_non_schengen"
        elif floor > 0:
            zone = "airside_schengen"

        floor_sources[floor_source] += 1
        places.append(
            {
                "id": f"{p['category']}_{p['osm_id']}",
                "osm_id": p["osm_id"],
                "name": p["name"],
                "category": p["category"],
                "lat": p["lat"],
                "lon": p["lon"],
                "x": round(px, 1),
                "y": round(py, 1),
                "floor": floor,
                "floor_source": floor_source,
                "zone": zone,
                "node_id": node_id,
                "hours": p.get("hours"),
                "website": p.get("website"),
                "accessible": p.get("wheelchair") != "no" if p.get("wheelchair") else None,
                "source": "OSM",
            }
        )

    # ---- чистка службових полів ----------------------------------------
    nodes_out = []
    for n in gb.nodes.values():
        clean = {k: v for k, v in n.items() if not k.startswith("_")}
        nodes_out.append(clean)
    nodes_out.sort(key=lambda n: (n["floor"], n["id"]))

    # ---- метрика графа --------------------------------------------------
    floors = sorted({n["floor"] for n in nodes_out})
    indoor_floors = [f for f in floors if f >= 0]
    connected: set[str] = set()
    for e in gb.edges:
        connected.add(e["a"])
        connected.add(e["b"])
    total_m = sum(e["meters"] for e in gb.edges)

    meta = {
        "airport": iata,
        "source": "OpenStreetMap",
        "license": "ODbL 1.0",
        "attribution": "© OpenStreetMap contributors",
        "generated_by": "tools/build_airport_graph.py",
        "projection": {
            "crs": "local-meters",
            "origin": {"lat": round(lat0, 7), "lon": round(lon0, 7)},
            "scale_px_per_m": scale,
            "plan_width": proj.width_px,
            "plan_height": proj.height_px,
            "meters_per_pixel": round(1 / scale, 4),
            "note": "x right, y down, north up; origin = pixel (0,0)",
        },
        "counts": {
            "nodes": len(nodes_out),
            "edges": len(gb.edges),
            "places": len(places),
            "gates": sum(1 for p in places if p["category"] == "gate"),
            "floors": len(floors),
            "isolated_nodes": len(nodes_out) - len(connected),
        },
        "zones": zone_stats,
        "total_walk_m": round(total_m, 1),
        "floors": floors,
        "indoor_floors": indoor_floors,
        "outdoor_floor": OUTDOOR_FLOOR,
        "inferred_bridges": bridge_count,
        "inferred_accessible_bridges": bridge_acc,
        "floor_sources": dict(floor_sources),
    }

    # ---- запис ----------------------------------------------------------
    def w(name: str, payload: Any) -> None:
        (pkg / name).write_text(
            json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8"
        )

    w("nodes.json", {"_comment": "Вузли графа (OSM, ODbL)", "nodes": nodes_out})
    w(
        "edges.json",
        {
            "_comment": "Ребра графа. type: walk|stairs|elevator|escalator|security|passport",
            "edges": gb.edges,
        },
    )
    w("places.json", {"_comment": "POI з OSM", "places": places})
    w("signs.json", {"_comment": "Заповнюється редактором", "signs": []})
    w("meta.json", meta)

    corpus_polygons = [
        [proj.to_m(lat, lon) for lon, lat in ring]
        for f in indoor.get("features", [])
        for ring in f["geometry"]["coordinates"]
    ]

    # ---- план PNG по поверхах -------------------------------------------
    plan_entries: list[dict[str, Any]] = []
    static_dir = STATIC_DIR / "airports" / iata
    if make_png:
        buildings_m = []
        for f in building.get("features", []):
            for ring in rings_of(f["geometry"]):
                buildings_m.append([proj.to_m(lat, lon) for lon, lat in ring])

        for floor in indoor_floors:
            rooms: list[tuple[list[tuple[float, float]], str, str | None]] = []
            for f in indoor.get("features", []):
                lvls = levels_of(f["properties"].get("level"))
                if floor not in lvls:
                    continue
                ring = f["geometry"]["coordinates"][0]
                poly = [proj.to_m(lat, lon) for lon, lat in ring]
                indoor_tag = f["properties"].get("indoor")
                kind = "room" if indoor_tag == "area" else "hall"
                rooms.append((poly, kind, f["properties"].get("name")))

            corridors = []
            for way in raw.get("ways", []):
                lvls = levels_of(way.get("level"))
                if lvls and floor not in lvls:
                    continue
                if not lvls:
                    continue  # зовнішні стежки на плані термінала не показуємо
                geom = way.get("geometry") or []
                if len(geom) < 2:
                    continue
                corridors.append([proj.to_m(p[0], p[1]) for p in geom])

            out_png = static_dir / f"plan_L{floor}.png"
            render_plan(
                out_png,
                proj,
                floor,
                buildings_m,
                rooms,
                corridors,
                gates_by_floor.get(floor, []),
                FLOOR_NAMES.get(floor, f"Level {floor}"),
            )
            plan_entries.append(
                {
                    "floor": floor,
                    "name": FLOOR_NAMES.get(floor, f"Level {floor}"),
                    "plan_url": f"/static/airports/{iata}/plan_L{floor}.png",
                    "corners": [[round(v, 7) for v in c] for c in proj.corners_lonlat()],
                    "size_px": [proj.width_px, proj.height_px],
                }
            )
            print(f"  план L{floor}: {out_png.name}  "
                  f"{proj.width_px}x{proj.height_px}  "
                  f"{out_png.stat().st_size / 1024:.0f} KB  "
                  f"rooms={len(rooms)} gates={len(gates_by_floor.get(floor, []))}")

    airport_name, airport_tz = _airport_meta(iata, timezone)
    config = {
        "iata": iata,
        "name": airport_name,
        "center": [round(lon0, 6), round(lat0, 6)],
        "zoom": 16.6,
        "bearing": 0,
        "timezone": airport_tz,
        "geofence_radius_m": 1500,
        "default_floor": 1,
        "floors": plan_entries,
        "zones_enforced": False,
        "routing": {
            "walk_mps": WALK_MPS,
            "wheelchair_mps": WHEELCHAIR_MPS,
            "control_penalty_m": 100,
            "elevator_cost_m": ELEVATOR_COST_M,
            "stairs_cost_m": STAIRS_PENALTY_M,
        },
        "tiles": {
            "style": "https://tiles.openfreemap.org/styles/liberty",
            "fallback_style": "https://demotiles.maplibre.org/style.json",
        },
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL 1.0",
    }
    w("config.json", config)

    print(f"\n{iata}: {len(nodes_out)} вузлів, {len(gb.edges)} ребер, "
          f"{len(places)} місць, поверхи {floors}")
    print(f"  зони: {zone_stats}")
    print(f"  ізольованих вузлів: {meta['counts']['isolated_nodes']}")
    print(f"  пішохідних метрів: {total_m:.0f} m")
    print(f"  пакет: {pkg.relative_to(BACKEND_DIR)}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Побудувати граф і план аеропорту з OSM")
    p.add_argument("iata", nargs="?", default="BUD")
    p.add_argument("--scale", type=float, default=2.0, help="пікселів на метр")
    p.add_argument("--snap", type=float, default=2.0, help="допуск склейки вузлів, м")
    p.add_argument(
        "--staple",
        type=float,
        default=60.0,
        help="макс. довжина моста між розірваними частинами графа, м",
    )
    p.add_argument("--no-png", action="store_true", help="не малювати plan_L*.png")
    p.add_argument("--timezone", default=None, help="IANA пояс, напр. Europe/Madrid (BUD/MAD/... відомі)")
    args = p.parse_args(argv)
    return build(args.iata.upper(), args.scale, args.snap, not args.no_png, args.staple, args.timezone)


if __name__ == "__main__":
    raise SystemExit(main())

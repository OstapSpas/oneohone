"""services/airport_graph.py — граф проходів аеропорту з пакета даних.

Пакет аеропорту (генерує `tools/build_airport_graph.py`):

    data/airports/BUD/config.json    метадані, поверхи, кути плану
    data/airports/BUD/nodes.json     вузли: lat, lon, x, y, floor, type, zone
    data/airports/BUD/edges.json     ребра: a, b, type, meters, accessible
    data/airports/BUD/places.json    POI: lat, lon, x, y, floor, zone, node_id
    data/airports/BUD/signs.json     таблички для /api/locate

Відмінність від `services.graph`:
    `graph.py` працює з пікселями старого ручного плану (data/nodes.json).
    Цей модуль працює з lat/lon реальних OSM-даних і є джерелом для
    `/api/airport/*`. Обидва співіснують, поки фронт не переїде повністю.

Ваги ребер:
    walk      -> довжина в метрах
    stairs    -> довжина + stairs_cost_m (штраф за сходи)
    elevator  -> elevator_cost_m (очікування ліфта)
    security  -> довжина + control_penalty_m (черга)
    passport  -> довжина + control_penalty_m

Доступність (`accessible=true`):
    виключає всі ребра з `accessible: false` (сходи), лишає ліфти.
"""
from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path
from typing import Any

import networkx as nx

from app.config import AIRPORTS_DIR
from app.services.geo import haversine_m

DEFAULT_AIRPORT = "BUD"

NOT_ACCESSIBLE_TYPES = {"stairs", "escalator"}
CONTROL_TYPES = {"security", "passport"}

PARTICULAR_FLOOR_CHANGE = {"elevator", "escalator", "stairs", "lift"}


# --------------------------------------------------------------------------- #
#  завантаження пакета
# --------------------------------------------------------------------------- #
def airport_dir(iata: str) -> Path:
    return AIRPORTS_DIR / (iata or DEFAULT_AIRPORT).upper()


def package_available(iata: str) -> bool:
    d = airport_dir(iata)
    return (d / "config.json").exists() and (d / "nodes.json").exists()


def _read(iata: str, name: str) -> Any:
    path = airport_dir(iata) / name
    if not path.exists():
        return None
    with path.open(encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=8)
def config(iata: str) -> dict[str, Any]:
    cfg = _read(iata, "config.json")
    if cfg is None:
        raise FileNotFoundError(f"config.json для {iata} не знайдено")
    return cfg


def routing_params(iata: str) -> dict[str, float]:
    cfg = config(iata)
    r = cfg.get("routing") or {}
    return {
        "walk_mps": float(r.get("walk_mps", 1.2)),
        "wheelchair_mps": float(r.get("wheelchair_mps", 0.9)),
        "control_penalty_m": float(r.get("control_penalty_m", 100.0)),
        "elevator_cost_m": float(r.get("elevator_cost_m", 25.0)),
        "stairs_cost_m": float(r.get("stairs_cost_m", 20.0)),
    }


def nodes(iata: str) -> list[dict[str, Any]]:
    return (_read(iata, "nodes.json") or {}).get("nodes", [])


def edges(iata: str) -> list[dict[str, Any]]:
    return (_read(iata, "edges.json") or {}).get("edges", [])


def places(iata: str) -> list[dict[str, Any]]:
    return (_read(iata, "places.json") or {}).get("places", [])


def signs(iata: str) -> list[dict[str, Any]]:
    return (_read(iata, "signs.json") or {}).get("signs", [])


def venue_info(iata: str) -> dict[str, dict[str, Any]]:
    """OSM place id -> bud.hu venue {budhu_name, area, hours (weekly), url} (tools/enrich_map_places.py)."""
    return (_read(iata, "venue_info.json") or {}).get("venues", {})


def curated_links(iata: str) -> dict[str, str]:
    """Curated place id (data/places.json) -> OSM place id (tools/link_curated_places.py)."""
    links = (_read(iata, "curated_links.json") or {}).get("links", {})
    return {cid: link["osm_place_id"] for cid, link in links.items() if link.get("osm_place_id")}


def floors(iata: str) -> list[dict[str, Any]]:
    return config(iata).get("floors", [])


@lru_cache(maxsize=8)
def node_index(iata: str) -> dict[str, dict[str, Any]]:
    return {n["id"]: n for n in nodes(iata)}


@lru_cache(maxsize=8)
def place_index(iata: str) -> dict[str, dict[str, Any]]:
    return {p["id"]: p for p in places(iata)}


# --------------------------------------------------------------------------- #
#  граф
# --------------------------------------------------------------------------- #
@lru_cache(maxsize=8)
def _build(iata: str) -> nx.Graph:
    params = routing_params(iata)
    g = nx.Graph()

    for n in nodes(iata):
        g.add_node(n["id"], **n)

    for e in edges(iata):
        a, b = e.get("a"), e.get("b")
        if a not in g or b not in g:
            continue
        etype = e.get("type", "walk")
        meters = float(e.get("meters", 0.0))

        # вага: довжина + штраф за тип переходу
        if etype == "elevator":
            weight = params["elevator_cost_m"]
        elif etype in {"stairs", "escalator"}:
            weight = meters + params["stairs_cost_m"]
        elif etype in CONTROL_TYPES:
            weight = meters + params["control_penalty_m"]
        else:
            weight = meters

        g.add_edge(
            a,
            b,
            meters=meters,
            type=etype,
            accessible=bool(e.get("accessible", etype not in NOT_ACCESSIBLE_TYPES)),
            floor_change=bool(
                e.get("floor_change")
                or g.nodes[a].get("floor") != g.nodes[b].get("floor")
            ),
            weight=max(weight, 0.1),
            inferred=bool(e.get("inferred", False)),
        )
    return g


def graph(iata: str = DEFAULT_AIRPORT) -> nx.Graph:
    return _build((iata or DEFAULT_AIRPORT).upper())


def reload(iata: str | None = None) -> None:
    """Скинути кеш після редагування пакета (викликає POST /save)."""
    if iata:
        _build.cache_clear()
        node_index.cache_clear()
        place_index.cache_clear()
        config.cache_clear()
        exit_points.cache_clear()
    else:
        _build.cache_clear()
        node_index.cache_clear()
        place_index.cache_clear()
        config.cache_clear()
        exit_points.cache_clear()


# --------------------------------------------------------------------------- #
#  розв'язання посилань
# --------------------------------------------------------------------------- #
def resolve(iata: str, ref: str) -> str | None:
    """node_id або place_id -> node_id.

    Приймає також людські посилання:
      `A12`        — номер гейта
      `gate_a12`   — id зі старого кураторського графа (data/places.json)
    """
    ref = (ref or "").strip()
    if not ref:
        return None
    if ref in node_index(iata):
        return ref
    p = place_index(iata).get(ref) or place_index(iata).get(curated_links(iata).get(ref, ""))
    if p and p.get("node_id"):
        return p["node_id"]

    # `gate_a12` / `gate_A12` -> `A12`: старі id мають префікс категорії
    key = ref.upper().replace("GATE", "").strip()
    if key.startswith("_"):
        key = key[1:]
    for p in places(iata):
        if p.get("category") == "gate" and key in gate_codes(p.get("name", "")):
            return p.get("node_id")
    return None


def gate_codes(name: str) -> set[str]:
    """'A12' -> {'A12'}; 'Gate H1/H3' (paired gates, e.g. Madrid T4) -> {'H1', 'H3', 'H1/H3'}."""
    base = (name or "").upper().replace("GATE", "").replace(" ", "")
    return {base} | {part for part in base.split("/") if part}


def nearest_node(
    iata: str, lat: float, lon: float, floor: int | None = None
) -> str | None:
    best, best_d = None, float("inf")
    for n in nodes(iata):
        if floor is not None and n.get("floor") != floor:
            continue
        d = haversine_m(lat, lon, n["lat"], n["lon"])
        if d < best_d:
            best, best_d = n["id"], d
    return best


# --------------------------------------------------------------------------- #
#  маршрут
# --------------------------------------------------------------------------- #
STEP_TEXT = {
    "security": "Go through security",
    "passport": "Go through passport control",
    "elevator": "Take the lift",
    "escalator": "Take the escalator",
    "stairs": "Take the stairs",
}


def _walk_steps(g: nx.Graph, path: list[str], accessible: bool) -> list[str]:
    """Людські кроки: переходи поверхів, контролі й ключові повороти.

    Важливо не спамити: назва зали (`T2 1-indulási szint`) трапляється на
    сотнях вузлів, тому кожен текст додаємо один раз.
    """
    steps: list[str] = []
    seen: set[str] = set()
    last_floor = g.nodes[path[0]].get("floor")

    def add(text: str) -> None:
        if text not in seen:
            seen.add(text)
            steps.append(text)

    for i in range(len(path) - 1):
        a, b = path[i], path[i + 1]
        e = g[a][b]
        etype = e.get("type")
        target = g.nodes[b]
        floor = target.get("floor")

        if etype in STEP_TEXT:
            text = STEP_TEXT[etype]
            if etype in PARTICULAR_FLOOR_CHANGE and floor != last_floor:
                text += f" to level {floor}"
            add(text)
        elif floor != last_floor:
            add(f"Go to level {floor}")

        # проміжний коридор — згадуємо орієнтир, але лише раз на назву
        if etype == "walk" and target.get("label") and i % 4 == 0:
            add(f'Walk towards {target["label"]}')

        last_floor = floor

    steps.append("You have arrived")
    return steps


def route(
    iata: str,
    src: str,
    dst: str,
    accessible: bool = False,
) -> dict[str, Any] | None:
    """Маршрут між точками. None — немає шляху або невідома точка."""
    a = resolve(iata, src)
    b = resolve(iata, dst)
    if not a or not b:
        return None

    g = graph(iata)
    if a not in g or b not in g:
        return None

    view = nx.subgraph_view(
        g,
        filter_edge=lambda u, v: (
            g[u][v].get("accessible", True)
            if accessible
            else True
        ),
    )

    try:
        path = nx.dijkstra_path(view, a, b, weight="weight")
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return None

    meters = sum(g[path[i]][path[i + 1]]["meters"] for i in range(len(path) - 1))
    params = routing_params(iata)
    speed = params["wheelchair_mps"] if accessible else params["walk_mps"]
    controls = sum(1 for i in range(len(path) - 1) if g[path[i]][path[i + 1]].get("type") in CONTROL_TYPES)
    minutes = round(meters / speed / 60 + controls * 1.5, 1)

    points = []
    for nid in path:
        n = g.nodes[nid]
        points.append(
            {
                "node_id": nid,
                "lat": n["lat"],
                "lon": n["lon"],
                "x": n.get("x"),
                "y": n.get("y"),
                "floor": n.get("floor", 1),
            }
        )

    inferred = sum(1 for i in range(len(path) - 1) if g[path[i]][path[i + 1]].get("inferred"))

    return {
        "airport": iata,
        "from_node": a,
        "to_node": b,
        "path": points,
        "distance_m": round(meters, 1),
        "minutes": minutes,
        "steps": _walk_steps(g, path, accessible),
        "accessible": accessible,
        "crosses_floors": len({p["floor"] for p in points}) > 1,
        "inferred_edges_used": inferred,
    }


# --------------------------------------------------------------------------- #
#  виходи з терміналу і «до найближчого»
# --------------------------------------------------------------------------- #
EXIT_SNAP_M = 60          # an OSM entrance farther than this from any walkable node is not used


def _level_numbers(raw: str | None) -> list[int]:
    out = []
    for part in str(raw or "").replace(",", ";").split(";"):
        try:
            out.append(int(float(part)))
        except ValueError:
            pass
    return out


@lru_cache(maxsize=8)
def exit_points(iata: str) -> tuple[dict[str, Any], ...]:
    """Terminal exits: [{node_id, name, source}], nearest walkable node for each.

    1. config.json `"exits": [node_id, ...]` — hand-picked, wins;
    2. OSM building entrances (entrance=*) at ground level — the real doors ("2B Terminal
       Érkezés"); entrances tagged only for upper levels (departures doors, level=1) are skipped:
       after landing people leave on the ground floor;
    3. fallback: a landside node inside the building next to an outdoor one.
    Nothing is invented: no entrances and no indoor/outdoor transition -> no exits.
    """
    idx = node_index(iata)
    manual = [n for n in (config(iata).get("exits") or []) if n in idx]
    if manual:
        return tuple({"node_id": n, "name": None, "source": "config"} for n in manual)

    raw = (_read(iata, "osm_graph_raw.json") or {}).get("nodes", [])
    found: dict[str, dict[str, Any]] = {}
    for e in raw:
        if not e.get("entrance") or e.get("lat") is None:
            continue
        levels = _level_numbers(e.get("level"))
        if levels and min(levels) > 0:
            continue
        pool = [n for n in idx.values() if not n.get("outdoor") and n.get("floor", 0) <= 0] or list(idx.values())
        best = min(pool, key=lambda n: haversine_m(e["lat"], e["lon"], n["lat"], n["lon"]))
        if haversine_m(e["lat"], e["lon"], best["lat"], best["lon"]) <= EXIT_SNAP_M:
            prev = found.get(best["id"])
            if prev is None or (not prev["name"] and e.get("name")):
                found[best["id"]] = {"node_id": best["id"], "name": e.get("name"),
                                     "source": f"OSM entrance {e.get('osm_id')}"}
    if found:
        return tuple(sorted(found.values(), key=lambda x: x["node_id"]))

    g = graph(iata)
    derived = [
        nid for nid, n in g.nodes(data=True)
        if n.get("zone") == "landside" and not n.get("outdoor")
        and any(g.nodes[m].get("outdoor") for m in g.neighbors(nid))
    ]
    return tuple({"node_id": n, "name": None, "source": "graph: indoor node next to outdoor"} for n in sorted(derived))


def exits(iata: str) -> tuple[str, ...]:
    return tuple(x["node_id"] for x in exit_points(iata))


def route_to_nearest(
    iata: str, src: str, targets: list[str] | tuple[str, ...], accessible: bool = False
) -> dict[str, Any] | None:
    """Найкоротший (за хвилинами) маршрут до будь-якої з цілей."""
    best = None
    for target in targets:
        r = route(iata, src, target, accessible=accessible)
        if r and (best is None or r["minutes"] < best["minutes"]):
            best = r
    return best


def route_to_exit(iata: str, src: str, accessible: bool = False) -> dict[str, Any] | None:
    """Після прильоту: маршрут до найближчого виходу з терміналу."""
    r = route_to_nearest(iata, src, exits(iata), accessible=accessible)
    if r:
        end = node_index(iata)[r["to_node"]]
        info = next((x for x in exit_points(iata) if x["node_id"] == r["to_node"]), {})
        r["exit"] = {"node_id": r["to_node"], "name": info.get("name"), "lat": end["lat"], "lon": end["lon"],
                     "floor": end.get("floor", 1)}
        if r["steps"] and r["steps"][-1] == "You have arrived":
            r["steps"][-1] = "Exit the terminal here"
    return r


def nearest_place(
    iata: str, lat: float, lon: float, floor: int | None = None
) -> dict[str, Any] | None:
    best, best_d = None, float("inf")
    for p in places(iata):
        if floor is not None and p.get("floor") != floor:
            continue
        d = haversine_m(lat, lon, p["lat"], p["lon"])
        if d < best_d:
            best, best_d = p, d
    return best


def stats(iata: str = DEFAULT_AIRPORT) -> dict[str, Any]:
    g = graph(iata)
    return {
        "airport": iata,
        "nodes": g.number_of_nodes(),
        "edges": g.number_of_edges(),
        "places": len(places(iata)),
        "floors": len(floors(iata)),
        "total_walk_m": round(sum(d.get("meters", 0) for _, _, d in g.edges(data=True)), 1),
    }


def distance_m(iata: str, a: str, b: str) -> float | None:
    """Відстань по графу — для сортування «що поруч»."""
    r = route(iata, a, b)
    return r["distance_m"] if r else None


def _unused(_: float) -> float:  # pragma: no cover - залишок для сумісності
    return math.inf

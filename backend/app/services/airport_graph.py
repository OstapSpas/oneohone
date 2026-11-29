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
from app.services import route_text
from app.services.geo import haversine_m
from app.services.walkable_geometry import Point, Polygon, can_connect, crosses_obstacle, project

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
            exit_only=bool(e.get("exit_only", False)),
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
        _floor_passages.cache_clear()
        english_names.cache_clear()
        _coordinate_graph.cache_clear()
    else:
        _build.cache_clear()
        node_index.cache_clear()
        place_index.cache_clear()
        config.cache_clear()
        exit_points.cache_clear()
        _floor_passages.cache_clear()
        english_names.cache_clear()
        _coordinate_graph.cache_clear()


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
    place = resolve_place(iata, ref)
    return place.get("node_id") if place else None


def resolve_place(iata: str, ref: str) -> dict[str, Any] | None:
    place = place_index(iata).get(ref) or place_index(iata).get(curated_links(iata).get(ref, ""))
    if place:
        return place
    # Gate codes and IDs from the legacy map resolve to the same physical POI.
    key = ref.upper().replace("GATE", "").strip().lstrip("_")
    return next(
        (p for p in places(iata) if p.get("category") == "gate" and key in gate_codes(p.get("name", ""))),
        None,
    )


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
MOVE_TYPES = {"elevator", "escalator", "stairs"}


@lru_cache(maxsize=8)
def english_names(iata: str) -> dict[str, str]:
    names = {}
    for cache in ("osm_cache_graph.json", "osm_cache_indoor.json"):
        for element in (_read(iata, cache) or {}).get("elements", []):
            tags = element.get("tags", {})
            if tags.get("name") and tags.get("name:en"):
                names[tags["name"]] = tags["name:en"]
    return names


def _walk_steps(iata: str, g: nx.Graph, path: list[str], lang: str = route_text.DEFAULT_LANG) -> list[str]:
    """Людські кроки: переходи поверхів, контролі й ключові повороти.

    Важливо не спамити: назва зали (`T2 1-indulási szint`) трапляється на
    сотнях вузлів, тому кожен текст додаємо один раз.
    """
    steps: list[str] = []
    seen: set[str] = set()
    last_floor = g.nodes[path[0]].get("floor")
    start_zone, end_zone = g.nodes[path[0]].get("zone"), g.nodes[path[-1]].get("zone")

    def control_needed(control: str) -> bool:
        """A control step only when the two ends of the trip need it: passport control between
        non-Schengen and anything else, security between landside and airside. Intermediate
        nodes can carry a wrong OSM zone (BUD: nodes right after security marked non-Schengen),
        which must not turn into "go through passport control" on the way to a Schengen gate."""
        if not start_zone or not end_zone:
            return True
        if control == "passport":
            return (start_zone == "airside_non_schengen") != (end_zone == "airside_non_schengen")
        if control == "security":
            return (start_zone == "landside") != (end_zone == "landside")
        return True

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

        leaving_airside = etype == "security" and target.get("zone") == "landside"
        if etype in CONTROL_TYPES:
            if not leaving_airside and control_needed(etype):
                add(route_text.step(lang, etype))
            if floor != last_floor:
                add(route_text.step(lang, "go_to_level", floor=floor))
        elif etype in MOVE_TYPES:
            if floor != last_floor:
                add(route_text.step(lang, f"{etype}_to", floor=floor))
            else:
                add(route_text.step(lang, etype))
        elif floor != last_floor:
            add(route_text.step(lang, "go_to_level", floor=floor))

        # проміжний коридор — згадуємо орієнтир, але лише раз на назву
        if etype == "walk" and target.get("label") and i % 4 == 0:
            name = route_text.label(target["label"], english_names(iata), lang)
            add(route_text.step(lang, "walk_towards", label=name))

        last_floor = floor

    steps.append(route_text.step(lang, "arrived"))
    return steps


MAX_ACCESS_LINK_M = 25
ON_PATH_TOLERANCE_M = 0.02
ESTIMATED_LINK_PENALTY_M = 100


def _lon_lat(point: dict[str, Any]) -> Point:
    return point["lon"], point["lat"]


def _same_zone(node: dict[str, Any], point: dict[str, Any]) -> bool:
    return not point.get("zone") or node.get("zone") == point["zone"]


def _same_spot(first: dict[str, Any], second: dict[str, Any]) -> bool:
    return first["floor"] == second.get("floor") and _lon_lat(first) == _lon_lat(second)


def place_point(place: dict[str, Any]) -> dict[str, Any]:
    return {"lat": place["lat"], "lon": place["lon"], "floor": place["floor"], "zone": place.get("zone")}


@lru_cache(maxsize=32)
def _floor_passages(iata: str, floor: int) -> tuple[list[Polygon], list[Polygon], list[tuple[Point, Point]]]:
    raw = _read(iata, "osm_cache_indoor.json") or {}
    tags = {element["id"]: element.get("tags", {}) for element in raw.get("elements", []) if element["type"] == "way"}
    passages, obstacles, walls = [], [], []
    for feature in (_read(iata, "indoor.geojson") or {}).get("features", []):
        props = feature["properties"]
        if floor not in (props.get("levels") or [props.get("floor")]):
            continue
        geometry = feature["geometry"]
        kind, coordinates = geometry["type"], geometry["coordinates"]
        osm = tags.get(props.get("osm_id"), {})
        restricted = (
            osm.get("access") in {"private", "no"}
            or osm.get("foot") in {"private", "no"}
            or osm.get("oneway:foot") == "yes"
            or osm.get("oneway") == "yes"
            or any(control in (props.get("name") or "").lower() for control in ("security check", "passport control"))
        )
        walkable = props.get("indoor") == "corridor" or osm.get("highway") in {"corridor", "footway", "pedestrian"}
        indoor = props.get("indoor")
        # Unclassified indoor areas are drawn as solid features and have no
        # verified through-access. A passage tag is required to cross one.
        blocked = restricted or indoor in {"wall", "room"} or bool(props.get("shop")) or (indoor == "area" and not walkable)
        if kind in {"Polygon", "MultiPolygon"}:
            polygons = [coordinates] if kind == "Polygon" else coordinates
            if blocked:
                obstacles.extend(polygons)
            elif walkable:
                passages.extend(polygons)
        elif blocked and kind in {"LineString", "MultiLineString"}:
            lines = [coordinates] if kind == "LineString" else coordinates
            for line in lines:
                walls.extend(zip(line, line[1:]))
    return passages, obstacles, walls


@lru_cache(maxsize=8)
def _coordinate_graph(iata: str) -> nx.Graph:
    """Prefer clear mapped paths while retaining the original graph connectivity."""
    g = graph(iata).copy()
    for a, b, edge in g.edges(data=True):
        start, end = g.nodes[a], g.nodes[b]
        if edge["type"] == "walk" and start["floor"] == end["floor"] and not edge["inferred"]:
            _, obstacles, walls = _floor_passages(iata, start["floor"])
            edge["inferred"] = crosses_obstacle(_lon_lat(start), _lon_lat(end), obstacles, walls)
        if edge["inferred"]:
            edge["weight"] += ESTIMATED_LINK_PENALTY_M
    return g


def _walkway_attachment(iata: str, g: nx.Graph, point: dict[str, Any]):
    location = _lon_lat(point)
    floor = point["floor"]
    candidates = []
    for a, b, edge in g.edges(data=True):
        if edge["inferred"] or edge["type"] != "walk" or {g.nodes[a]["floor"], g.nodes[b]["floor"]} != {floor}:
            continue
        if not _same_zone(g.nodes[a], point) or not _same_zone(g.nodes[b], point):
            continue
        fraction, projection = project(location, _lon_lat(g.nodes[a]), _lon_lat(g.nodes[b]))
        distance = haversine_m(location[1], location[0], projection[1], projection[0])
        if distance <= MAX_ACCESS_LINK_M:
            candidates.append((distance, a, b, fraction, projection))
    for candidate in sorted(candidates):
        distance, _, _, _, projection = candidate
        if distance <= ON_PATH_TOLERANCE_M or can_connect(location, projection, *_floor_passages(iata, floor)):
            return candidate
    return None


def _estimated_attachment(iata: str, g: nx.Graph, point: dict[str, Any], anchor: str) -> tuple[str, float]:
    location = _lon_lat(point)
    floor = point["floor"]
    distance = lambda nid: haversine_m(point["lat"], point["lon"], g.nodes[nid]["lat"], g.nodes[nid]["lon"])
    component = nx.node_connected_component(g, anchor)
    candidates = sorted(
        (distance(nid), nid)
        for nid in component
        if g.nodes[nid]["floor"] == floor and _same_zone(g.nodes[nid], point)
    )
    _, obstacles, walls = _floor_passages(iata, floor)
    for meters, node in candidates:
        if meters > MAX_ACCESS_LINK_M:
            break
        if not crosses_obstacle(location, _lon_lat(g.nodes[node]), obstacles, walls):
            return node, meters
    # Preserve the graph's existing nearest-node snap if the floor plan
    # cannot verify a clear approach. The renderer marks this link as estimated.
    if g.nodes[anchor]["floor"] == floor or not candidates:
        return anchor, distance(anchor)
    meters, node = candidates[0]
    return node, meters


def _with_endpoints(iata: str, g: nx.Graph, endpoints: dict[str, tuple[dict[str, Any], str]]) -> nx.Graph:
    result = g.copy()
    splits = {}
    for endpoint, (location, anchor) in endpoints.items():
        component = g.subgraph(nx.node_connected_component(g, anchor))
        attachment = _walkway_attachment(iata, component, location)
        result.add_node(endpoint, **location)
        if attachment is None:
            link, distance = _estimated_attachment(iata, component, location, anchor)
            result.add_edge(endpoint, link, type="walk", meters=distance, weight=distance, accessible=True, inferred=True)
            continue
        distance, a, b, fraction, (lon, lat) = attachment
        if fraction == 0 or fraction == 1:
            link = a if fraction == 0 else b
        else:
            link = f"{endpoint}:walkway"
            result.add_node(link, lon=lon, lat=lat, floor=location["floor"], zone=location.get("zone"))
            splits.setdefault((a, b), []).append((fraction, link))
        result.add_edge(endpoint, link, type="walk", meters=distance, weight=distance, accessible=True, inferred=False)

    for (a, b), cuts in splits.items():
        original = g[a][b]
        points = [(0.0, a), *sorted(cuts), (1.0, b)]
        result.remove_edge(a, b)
        for (start_fraction, start), (end_fraction, end) in zip(points, points[1:]):
            fraction = end_fraction - start_fraction
            result.add_edge(start, end, **{
                **original, "weight": original["weight"] * fraction, "meters": original["meters"] * fraction,
            })
    return result


def route(
    iata: str,
    src: str,
    dst: str,
    accessible: bool = False,
    *,
    origin: dict[str, Any] | None = None,
    lang: str = route_text.DEFAULT_LANG,
) -> dict[str, Any] | None:
    """Маршрут між точками. None — немає шляху або невідома точка."""
    a = resolve(iata, src)
    b = resolve(iata, dst)
    if not a or not b:
        return None

    g = graph(iata) if origin is None else _coordinate_graph(iata)
    if a not in g or b not in g:
        return None

    destination = resolve_place(iata, dst) if dst not in g else None
    route_details = {"airport": iata}
    if destination:
        route_details["destination"] = {key: destination[key] for key in ("id", "lat", "lon", "floor")}
    if origin is not None:
        route_details.update(origin=origin, unmapped_endpoints=[])

    def unavailable(unmapped_endpoints):
        # The selected coordinates remain available for the map pins. A graph
        # node reached only by proximity is not a valid route endpoint.
        return {
            **route_details, "from_node": a, "to_node": b, "unmapped_endpoints": unmapped_endpoints,
            "path": [], "distance_m": 0, "minutes": 0, "steps": [], "accessible": accessible,
            "crosses_floors": False, "inferred_edges_used": 0,
        }

    view = nx.subgraph_view(g, filter_edge=lambda u, v: not accessible or g[u][v]["accessible"])
    destination_point = place_point(destination) if destination else None
    if origin is not None and destination_point and _same_spot(origin, destination_point):
        view = nx.Graph()
        a = b = "@origin"
        view.add_node(a, **origin)
    else:
        endpoints = {}
        if origin is not None and (not _same_spot(origin, g.nodes[a]) or not view.degree(a)):
            endpoints["@origin"] = ({**origin, "zone": g.nodes[a].get("zone")}, a)
        if destination_point and (not _same_spot(destination_point, g.nodes[b]) or not view.degree(b)):
            endpoints["@destination"] = (destination_point, b)
        if endpoints:
            view = _with_endpoints(iata, view, endpoints)
            if "@origin" in endpoints:
                a = "@origin"
            if "@destination" in endpoints:
                b = "@destination"
    route_graph = view

    def step_weight(start, end, edge):
        if edge.get("exit_only") and route_graph.nodes[end].get("zone") != "landside":
            return None
        return edge["weight"]

    try:
        path = nx.dijkstra_path(route_graph, a, b, weight=step_weight)
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return unavailable([]) if origin is not None else None

    meters = sum(route_graph[path[i]][path[i + 1]]["meters"] for i in range(len(path) - 1))
    params = routing_params(iata)
    speed = params["wheelchair_mps"] if accessible else params["walk_mps"]
    controls = sum(1 for i in range(len(path) - 1) if route_graph[path[i]][path[i + 1]].get("type") in CONTROL_TYPES)
    minutes = round(meters / speed / 60 + controls * 1.5, 1)

    points = []
    for index, nid in enumerate(path):
        n = route_graph.nodes[nid]
        incoming = route_graph[path[index - 1]][nid] if index else {}
        points.append(
            {
                "node_id": nid,
                "lat": n["lat"],
                "lon": n["lon"],
                "x": n.get("x"),
                "y": n.get("y"),
                "floor": n.get("floor", 1),
                "estimated_from_previous": bool(incoming.get("inferred")),
            }
        )

    inferred = sum(1 for i in range(len(path) - 1) if route_graph[path[i]][path[i + 1]].get("inferred"))

    return {
        **route_details,
        "from_node": a,
        "to_node": b,
        "path": points,
        "distance_m": round(meters, 1),
        "minutes": minutes,
        "steps": _walk_steps(iata, route_graph, path, lang),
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
    iata: str, src: str, targets: list[str] | tuple[str, ...], accessible: bool = False,
    *, origin: dict[str, Any] | None = None, lang: str = route_text.DEFAULT_LANG,
) -> dict[str, Any] | None:
    """Найкоротший (за хвилинами) маршрут до будь-якої з цілей."""
    best = None
    unavailable = None
    for target in targets:
        r = route(iata, src, target, accessible=accessible, origin=origin, lang=lang)
        if r is None:
            continue
        if not r["path"]:
            unavailable = r
        elif best is None or r["minutes"] < best["minutes"]:
            best = r
    return best or unavailable


def route_to_exit(iata: str, src: str, accessible: bool = False,
                  *, origin: dict[str, Any] | None = None,
                  lang: str = route_text.DEFAULT_LANG) -> dict[str, Any] | None:
    """Після прильоту: маршрут до найближчого виходу з терміналу."""
    r = route_to_nearest(iata, src, exits(iata), accessible=accessible, origin=origin, lang=lang)
    if r and r["path"]:
        end = node_index(iata)[r["to_node"]]
        info = next((x for x in exit_points(iata) if x["node_id"] == r["to_node"]), {})
        r["exit"] = {"node_id": r["to_node"], "name": info.get("name"), "lat": end["lat"], "lon": end["lon"],
                     "floor": end.get("floor", 1)}
        if r["steps"] and r["steps"][-1] == route_text.step(lang, "arrived"):
            r["steps"][-1] = route_text.step(lang, "exit")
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

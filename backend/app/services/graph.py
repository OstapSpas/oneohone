"""Граф проходів терміналу + Дейкстра.

- вага = довжина ребра в метрах
- accessible=True -> виключаємо escalator / stairs
- перетин зон контролюється: landside -> airside лише через `security`,
  Шенген -> не-Шенген лише через `passport` (маршрут сам їх проходить)
- minutes: 1.2 м/с (пішки), 0.9 м/с (візок)
"""
from __future__ import annotations

from typing import Any

import networkx as nx

from app.models.schemas import PathPoint, Route
from app.services import data

WALK_MPS = 1.2
WHEELCHAIR_MPS = 0.9
CONTROL_TYPES = {"security", "passport"}

_G: nx.Graph | None = None


def _build_graph() -> nx.Graph:
    g = nx.Graph()
    for n in data.nodes():
        g.add_node(n["id"], **n)

    for e in data.edges():
        if e["from"] not in g or e["to"] not in g:
            continue
        g.add_edge(
            e["from"],
            e["to"],
            meters=float(e.get("meters", 0)),
            type=e.get("type", "corridor"),
            accessible=bool(e.get("accessible", True)),
            floor_change=bool(e.get("floor_change", False)),
        )
    return g


def graph() -> nx.Graph:
    global _G
    if _G is None:
        _G = _build_graph()
    return _G


def reload_graph() -> None:
    global _G
    _G = None


# --------------------------------------------------------------------------- #
#  Перевірка доступності ребра/зони
# --------------------------------------------------------------------------- #
def _edge_allowed(g: nx.Graph, u: str, v: str, accessible: bool) -> bool:
    e = g.edges[u, v]
    if accessible and not e.get("accessible", True):
        return False
    if e.get("type") in {"escalator", "stairs"} and accessible:
        return False

    # зональні правила: не можна «перестрибнути» контроль
    zu = g.nodes[u].get("zone")
    zv = g.nodes[v].get("zone")
    etype = e.get("type")

    def is_airside(z: str | None) -> bool:
        return bool(z and z.startswith("airside"))

    if zu == "landside" and is_airside(zv) and etype != "security":
        # єдиний дозволений перехід landside->airside — через security
        # (але ноди pass_control мають власні зони, тож перевіряємо лише landside->airside напряму)
        return False
    if is_airside(zu) and zv == "landside" and etype != "security":
        return False

    # Шенген <-> не-Шенген лише через passport
    if (
        zu == "airside_schengen" and zv == "airside_non_schengen" and etype != "passport"
    ) or (
        zu == "airside_non_schengen" and zv == "airside_schengen" and etype != "passport"
    ):
        return False

    return True


def _weight(g: nx.Graph, u: str, v: str, accessible: bool) -> float:
    meters = float(g.edges[u, v].get("meters", 0))
    # універсальна вага: метри + штраф за очікування на контролі
    etype = g.edges[u, v].get("type")
    if etype in CONTROL_TYPES:
        meters += 100  # ≈ 1.5 хв на чергу — впливає на вибір шляху
    return max(meters, 0.1)


# --------------------------------------------------------------------------- #
#  Розв'язання "from"/"to": node_id або place_id
# --------------------------------------------------------------------------- #
def resolve_point(ref: str) -> str | None:
    """Приймає node_id або place_id, повертає node_id."""
    ref = (ref or "").strip()
    if not ref:
        return None
    if ref in data.node_index():
        return ref
    place = data.place_index().get(ref)
    if place:
        return place["node_id"]
    return None


def nearest_node(x: float, y: float, floor: int | None = None) -> str | None:
    """Найближчий вузол до пікселя на плані — для «Де я?» за GPS/фото."""
    best, best_d = None, float("inf")
    for n in data.nodes():
        if floor is not None and n.get("floor") != floor:
            continue
        d = (n["x"] - x) ** 2 + (n["y"] - y) ** 2
        if d < best_d:
            best, best_d = n["id"], d
    return best


def nearest_place(x: float, y: float, floor: int | None = None) -> dict[str, Any] | None:
    """Найближчий POI до пікселя на плані (для `GET /api/locate` без OCR)."""
    best, best_d = None, float("inf")
    for p in data.places():
        if floor is not None and p.get("floor") != floor:
            continue
        d = (p["x"] - x) ** 2 + (p["y"] - y) ** 2
        if d < best_d:
            best, best_d = p, d
    return best


# зворотна сумісність для AI-модуля, який міг викликати приватну назву
_nearest_node = nearest_node


# --------------------------------------------------------------------------- #
#  Побудова маршруту
# --------------------------------------------------------------------------- #
def _steps(g: nx.Graph, nodes: list[str], accessible: bool) -> list[str]:
    steps: list[str] = []
    seen_controls: set[str] = set()

    for i in range(len(nodes) - 1):
        u, v = nodes[i], nodes[i + 1]
        e = g.edges[u, v]
        etype = e.get("type")
        vlabel = g.nodes[v].get("label", v)

        if etype == "security" and "security" not in seen_controls:
            steps.append("Пройдіть контроль безпеки")
            seen_controls.add("security")
            continue
        if etype == "passport" and "passport" not in seen_controls:
            steps.append("Пройдіть паспортний контроль (зона не-Шенген)")
            seen_controls.add("passport")
            continue
        if etype == "lift":
            steps.append("Скористайтеся ліфтом, щоб змінити поверх" if accessible else "Підніміться ліфтом на інший поверх")
            continue
        if etype == "escalator":
            steps.append("Підніміться ескалатором")
            continue
        if etype == "stairs":
            steps.append("Підніміться сходами")
            continue

        # звичайний коридор — додаємо лише «поворотні» точки, щоб не спамити
        if i == len(nodes) - 2:
            steps.append(f"Прямуйте до {vlabel}")
        elif i % 3 == 0:
            steps.append(f"Пройдіть до {vlabel}")

    if not steps:
        steps.append("Ви вже на місці")
    return steps


def _point(node: dict) -> PathPoint:
    """Вузол графа -> PathPoint. lat/lon може не бути (старі пакети) — тоді лишаємо None."""
    return PathPoint(
        x=node["x"],
        y=node["y"],
        floor=node.get("floor", 1),
        lat=node.get("lat"),
        lon=node.get("lon"),
    )


def route(from_ref: str, to_ref: str, accessible: bool = False) -> Route | None:
    """Побудувати маршрут. None — якщо точки не знайдено."""
    src = resolve_point(from_ref)
    dst = resolve_point(to_ref)
    if not src or not dst:
        return None

    g = graph()
    if src not in g or dst not in g:
        return None

    if src == dst:
        n = g.nodes[src]
        return Route(
            from_node=src,
            to_node=dst,
            path=[_point(n)],
            distance_m=0.0,
            minutes=0.0,
            steps=["Ви вже на місці"],
            accessible=accessible,
        )

    # будуємо підграф із дозволеними ребрами
    view = nx.subgraph_view(
        g,
        filter_edge=lambda u, v: _edge_allowed(g, u, v, accessible),
    )

    try:
        path = nx.dijkstra_path(
            view, src, dst, weight=lambda u, v, d: _weight(g, u, v, accessible)
        )
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return None

    distance = sum(float(g.edges[path[i], path[i + 1]].get("meters", 0)) for i in range(len(path) - 1))
    speed = WHEELCHAIR_MPS if accessible else WALK_MPS
    # +1.5 хв на кожен контроль (черга)
    controls = sum(1 for i in range(len(path) - 1) if g.edges[path[i], path[i + 1]].get("type") in CONTROL_TYPES)
    minutes = round(distance / speed / 60 + controls * 1.5, 1)

    return Route(
        from_node=src,
        to_node=dst,
        path=[_point(g.nodes[n]) for n in path],
        distance_m=round(distance, 1),
        minutes=minutes,
        steps=_steps(g, path, accessible),
        accessible=accessible,
    )


def nearest_node_to_place(place_id: str) -> str | None:
    place = data.place_index().get(place_id)
    return place["node_id"] if place else None


def distance_between_nodes(a: str, b: str) -> float | None:
    """Відстань по графу — для сортування `near_node` у /api/places."""
    r = route(a, b, accessible=False)
    return r.distance_m if r else None


def route_to(from_ref: str, to_ref: str, accessible: bool = False) -> Route | None:
    """Alias за контрактом брифу (services.graph.route_to) — для AI-агента."""
    return route(from_ref, to_ref, accessible=accessible)

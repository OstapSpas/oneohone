"""GET /api/places — точки плану з фільтрами."""
from __future__ import annotations

from fastapi import APIRouter, Query

from app.models.schemas import Place
from app.services import data, geo, graph, venue_images

router = APIRouter(prefix="/api/places", tags=["places"])


@router.get("", response_model=list[Place])
async def list_places(
    category: str | None = Query(None, description="food|cafe|toilet|pharmacy|gate|info|..."),
    zone: str | None = Query(None, description="landside|airside_schengen|airside_non_schengen"),
    floor: int | None = Query(None),
    near_node: str | None = Query(None, description="Сортувати за відстанню по графу від цього вузла"),
    open_now: bool = Query(False, description="Лише відкриті зараз (Europe/Budapest)"),
    from_: str | None = Query(None, alias="from", description="Вузол/місце пасажира: додає walk_minutes"),
    gate: str | None = Query(None, description="Гейт (A3 або gate_a3): додає on_route_to_gate (потрібен from)"),
    accessible: bool = Query(False, description="Час і маршрути без сходів"),
) -> list[Place]:
    items = list(data.places())

    if category:
        cats = {c.strip() for c in category.split(",") if c.strip()}
        items = [p for p in items if p.get("category") in cats]
    if zone:
        items = [p for p in items if p.get("zone") == zone]
    if floor is not None:
        items = [p for p in items if p.get("floor") == floor]
    if open_now:
        items = [p for p in items if geo.is_open_now(p.get("hours"))]

    if near_node:
        node = graph.resolve_point(near_node)
        if node:
            ranked = []
            for p in items:
                d = graph.distance_between_nodes(node, p["node_id"])
                ranked.append((d if d is not None else 10_000, p))
            ranked.sort(key=lambda t: t[0])
            items = [p for _, p in ranked]

    items = [_with_photo(p) for p in _with_map_links(items)]
    if from_:
        return _with_walking(items, from_, gate, accessible)
    return [Place(**p) for p in items]


def _with_photo(place: dict) -> dict:
    url, credit = venue_images.photo_for(place)
    return {**place, "image_url": url, "image_credit": credit}


def _with_map_links(items: list[dict]) -> list[dict]:
    """Curated places linked to the OSM map get map_place_id and the map's lat/lon."""
    from app.services import airport_graph as ag

    if not ag.package_available("BUD"):
        return items
    links, index = ag.curated_links("BUD"), ag.place_index("BUD")
    out = []
    for p in items:
        osm = index.get(links.get(p["id"], ""))
        if osm:
            p = {**p, "map_place_id": osm["id"], "lat": p.get("lat") or osm["lat"], "lon": p.get("lon") or osm["lon"]}
        out.append(p)
    return out


# Заклад «по дорозі до гейта», якщо заход до нього додає не більше цих хвилин.
ON_ROUTE_DETOUR_MIN = 2.0


def _gate_ref(gate: str) -> str:
    gate = gate.strip()
    if gate in data.place_index():
        return gate
    return f"gate_{gate.lower().removeprefix('gate_').removeprefix('gate ')}"


def _with_walking(items: list[dict], start: str, gate: str | None, accessible: bool) -> list[Place]:
    """Одним запитом замість окремого /api/route на кожен заклад (так рахував застосунок)."""
    to_gate = graph.route(start, _gate_ref(gate), accessible) if gate else None
    out = []
    for p in items:
        to_place = graph.route(start, p["id"], accessible)
        walk = max(1, round(to_place.minutes)) if to_place else None
        on_route = None
        if to_gate and to_place:
            onward = graph.route(p["id"], _gate_ref(gate), accessible)
            detour = (to_place.minutes + onward.minutes - to_gate.minutes) if onward else None
            on_route = detour is not None and detour <= ON_ROUTE_DETOUR_MIN
        out.append(Place(**p, walk_minutes=walk, on_route_to_gate=on_route))
    return out


@router.get("/categories", response_model=list[str])
async def categories() -> list[str]:
    return sorted({p.get("category") for p in data.places() if p.get("category")})


@router.get("/{place_id}", response_model=Place)
async def get_place(place_id: str) -> Place:
    from fastapi import HTTPException

    place = data.place_index().get(place_id)
    if not place:
        raise HTTPException(status_code=404, detail=f"Місце '{place_id}' не знайдено")
    return Place(**_with_photo(place))

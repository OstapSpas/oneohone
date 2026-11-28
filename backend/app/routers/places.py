"""GET /api/places — точки плану з фільтрами."""
from __future__ import annotations

from fastapi import APIRouter, Query

from app.models.schemas import Place
from app.services import data, geo, graph

router = APIRouter(prefix="/api/places", tags=["places"])


@router.get("", response_model=list[Place])
async def list_places(
    category: str | None = Query(None, description="food|cafe|toilet|pharmacy|gate|info|..."),
    zone: str | None = Query(None, description="landside|airside_schengen|airside_non_schengen"),
    floor: int | None = Query(None),
    near_node: str | None = Query(None, description="Сортувати за відстанню по графу від цього вузла"),
    open_now: bool = Query(False, description="Лише відкриті зараз (Europe/Budapest)"),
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

    return [Place(**p) for p in items]


@router.get("/categories", response_model=list[str])
async def categories() -> list[str]:
    return sorted({p.get("category") for p in data.places() if p.get("category")})


@router.get("/{place_id}", response_model=Place)
async def get_place(place_id: str) -> Place:
    from fastapi import HTTPException

    place = data.place_index().get(place_id)
    if not place:
        raise HTTPException(status_code=404, detail=f"Місце '{place_id}' не знайдено")
    return Place(**place)

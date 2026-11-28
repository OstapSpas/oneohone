"""routers/airport.py — API пакета аеропорту (карта + граф).

Префікс: `/api/airport/{iata}`

    GET /config                      метадані, поверхи, кути плану, zoom
    GET /building                    GeoJSON полігонів термінала (3D)
    GET /indoor                      GeoJSON приміщень по поверхах
    GET /places                      POI (фільтри: category, floor, zone, q)
    GET /nodes                       вузли графа (фільтри: floor, type)
    GET /edges                       ребра графа
    GET /floors                      легкий список поверхів
    GET /nearest?lat&lon&floor       найближчий вузол до GPS
    GET /node/{node_id}              один вузол (для «Де я?»)
    GET /route?src&dst&accessible    маршрут
    GET /stats                       розміри графа

Пакет генерується offline (tools/fetch_osm.py -> tools/build_airport_graph.py),
рантайм у мережу не ходить: усе читається з `data/airports/{IATA}/`.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Response

from app.config import AIRPORTS_DIR
from app.services import airport_graph as ag

router = APIRouter(prefix="/api/airport/{iata}", tags=["airport"])

CACHE_CONTROL = "public, max-age=300"


def _pkg(iata: str) -> Path:
    d = AIRPORTS_DIR / iata.upper()
    if not (d / "config.json").exists():
        raise HTTPException(
            status_code=404,
            detail=(
                f"Пакет аеропорту '{iata.upper()}' не знайдено. "
                f"Запустіть: python tools/fetch_osm.py {iata.upper()} && "
                f"python tools/build_airport_graph.py {iata.upper()}"
            ),
        )
    return d


def _json(payload: Any, cache: str = CACHE_CONTROL) -> Response:
    return Response(
        content=json.dumps(payload, ensure_ascii=False),
        media_type="application/json; charset=utf-8",
        headers={"Cache-Control": cache},
    )


def _load_geojson(iata: str, name: str, what: str) -> Response:
    path = _pkg(iata) / name
    if not path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"{what} не згенеровано. Запустіть: python tools/fetch_osm.py {iata.upper()}",
        )
    return Response(
        content=path.read_text(encoding="utf-8"),
        media_type="application/geo+json",
        headers={"Cache-Control": "public, max-age=86400"},
    )


# --------------------------------------------------------------------------- #
#  читання
# --------------------------------------------------------------------------- #
@router.get("/config")
async def get_config(iata: str) -> Response:
    """Конфіг карти: центр, zoom, поверхи з кутами плану, атрибуція."""
    _pkg(iata)
    return _json(ag.config(iata.upper()))


@router.get("/stats")
async def get_stats(iata: str) -> Response:
    _pkg(iata)
    return _json(ag.stats(iata.upper()))


@router.get("/floors")
async def get_floors(iata: str) -> Response:
    _pkg(iata)
    return _json(ag.floors(iata.upper()))


@router.get("/building")
async def get_building(iata: str) -> Response:
    """Полігони термінала з висотою — для fill-extrusion у MapLibre."""
    return _load_geojson(iata, "building.geojson", "building.geojson")


@router.get("/indoor")
async def get_indoor(iata: str) -> Response:
    """Приміщення й зали з `level` — шар поверхів."""
    return _load_geojson(iata, "indoor.geojson", "indoor.geojson")


@router.get("/places")
async def get_places(
    iata: str,
    category: str | None = Query(None, description="gate,food,cafe,toilet,shop,..."),
    floor: int | None = Query(None),
    zone: str | None = Query(None, description="landside|airside_schengen|airside_non_schengen"),
    q: str | None = Query(None, description="Пошук за назвою (без регістру)"),
    limit: int = Query(1000, ge=1, le=5000),
) -> Response:
    _pkg(iata)
    code = iata.upper()
    items = list(ag.places(code))

    if category:
        cats = {c.strip().lower() for c in category.split(",") if c.strip()}
        items = [p for p in items if str(p.get("category", "")).lower() in cats]
    if floor is not None:
        items = [p for p in items if p.get("floor") == floor]
    if zone:
        items = [p for p in items if p.get("zone") == zone]
    if q:
        needle = q.strip().lower()
        items = [p for p in items if needle in str(p.get("name", "")).lower()]

    return _json({"airport": code, "count": len(items), "places": items[:limit]})


@router.get("/nodes")
async def get_nodes(
    iata: str,
    floor: int | None = Query(None, description="Лише вузли цього поверху"),
    ntype: str | None = Query(None, alias="type", description="corridor|elevator|stairs|path"),
) -> Response:
    _pkg(iata)
    items = list(ag.nodes(iata.upper()))
    if floor is not None:
        items = [n for n in items if n.get("floor") == floor]
    if ntype:
        items = [n for n in items if n.get("type") == ntype]
    return _json({"count": len(items), "nodes": items})


@router.get("/edges")
async def get_edges(iata: str, etype: str | None = Query(None, alias="type")) -> Response:
    _pkg(iata)
    items = list(ag.edges(iata.upper()))
    if etype:
        items = [e for e in items if e.get("type") == etype]
    return _json({"count": len(items), "edges": items})


@router.get("/node/{node_id}")
async def get_node(iata: str, node_id: str) -> Response:
    """Один вузол — щоб `/api/locate` міг віддати координати.

    Приймає і `n0226`, і `gate_2199892797`, і людський номер гейта `A12`.
    """
    _pkg(iata)
    nid = ag.resolve(iata.upper(), node_id)
    n = ag.node_index(iata.upper()).get(nid) if nid else None
    if not n:
        raise HTTPException(status_code=404, detail=f"Вузол '{node_id}' не знайдено")
    return _json(n)


@router.get("/nearest")
async def get_nearest(
    iata: str,
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    floor: int | None = Query(None),
) -> Response:
    """Найближчий вузол до GPS-точки (без урахування поверху, якщо не задано)."""
    _pkg(iata)
    code = iata.upper()
    nid = ag.nearest_node(code, lat, lon, floor)
    if not nid:
        raise HTTPException(status_code=404, detail="У пакеті немає вузлів")
    n = ag.node_index(code)[nid]
    from app.services.geo import haversine_m

    # `node_id` — за контрактом (map-2.5d.md §A4), `id` — те саме поле вузла.
    return _json(
        {
            **n,
            "node_id": n["id"],
            "distance_m": round(haversine_m(lat, lon, n["lat"], n["lon"]), 1),
        }
    )


@router.get("/route")
async def get_route(
    iata: str,
    src: str = Query(..., description="node_id або place_id"),
    dst: str = Query(..., description="node_id або place_id"),
    accessible: bool = Query(False, description="true -> без сходів"),
) -> Response:
    """Маршрут між точками в реальних координатах."""
    _pkg(iata)
    code = iata.upper()

    if not ag.resolve(code, src):
        raise HTTPException(status_code=404, detail=f"Невідома точка старту '{src}'")
    if not ag.resolve(code, dst):
        raise HTTPException(status_code=404, detail=f"Невідома точка призначення '{dst}'")

    result = ag.route(code, src, dst, accessible=accessible)
    if result is None:
        detail = f"Маршрут {src} -> {dst} недоступний"
        if accessible:
            detail += " (доступним шляхом — можливо, потрібен ліфт)"
        raise HTTPException(status_code=404, detail=detail)

    return _json(result)

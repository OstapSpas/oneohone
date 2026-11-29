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

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile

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

    # curated ids (data/places.json) linked to these map places: the app can match either
    aliases: dict[str, list[str]] = {}
    for curated_id, osm_id in ag.curated_links(code).items():
        aliases.setdefault(osm_id, []).append(curated_id)
    items = [{**p, "aliases": aliases[p["id"]]} if p["id"] in aliases else p for p in items]
    items = [_with_photo(_with_venue_info(code, p)) for p in items]
    return _json({"airport": code, "count": len(items), "places": items[:limit]})


def _with_venue_info(iata: str, place: dict) -> dict:
    """bud.hu weekly hours + link for map places matched to a bud.hu venue."""
    from datetime import datetime

    from app.services.geo import BUDAPEST

    v = ag.venue_info(iata).get(place["id"])
    if not v:
        return place
    week = v.get("hours") or {}
    today = week.get(datetime.now(BUDAPEST).strftime("%A").lower())
    return {**place, "hours_week": week, "hours_today": today, "hours": place.get("hours") or today,
            "url": v.get("url"), "info_source": "bud.hu", "budhu_name": v.get("budhu_name")}


def _with_photo(place: dict) -> dict:
    """Venue photo (bud.hu) or a generic one for toilets/ATMs/… — at any airport."""
    from app.services.venue_images import photo_for

    url, credit = photo_for(place)
    return {**place, "image_url": url, "image_credit": credit} if url else place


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


def _route_origin(
    start_lat: float | None = Query(None, ge=-90, le=90),
    start_lon: float | None = Query(None, ge=-180, le=180),
    start_floor: int | None = Query(None),
) -> dict[str, Any] | None:
    if start_lat is None and start_lon is None and start_floor is None:
        return None
    if start_lat is None or start_lon is None or start_floor is None:
        raise HTTPException(status_code=422, detail="Supply start_lat, start_lon, and start_floor together")
    return {"lat": start_lat, "lon": start_lon, "floor": start_floor}


@router.get("/route")
async def get_route(
    iata: str,
    src: str = Query(..., description="node_id або place_id"),
    dst: str = Query(..., description="node_id або place_id"),
    accessible: bool = Query(False, description="true -> без сходів"),
    origin: dict[str, Any] | None = Depends(_route_origin),
    lang: str = Query("en", pattern="^(en|uk|hu|de)$"),
) -> Response:
    """Маршрут між точками в реальних координатах."""
    _pkg(iata)
    code = iata.upper()

    if not ag.resolve(code, src):
        raise HTTPException(status_code=404, detail=f"Невідома точка старту '{src}'")
    if not ag.resolve(code, dst):
        raise HTTPException(status_code=404, detail=f"Невідома точка призначення '{dst}'")

    result = ag.route(code, src, dst, accessible=accessible, origin=origin, lang=lang)
    if result is None:
        detail = f"Маршрут {src} -> {dst} недоступний"
        if accessible:
            detail += " (доступним шляхом — можливо, потрібен ліфт)"
        raise HTTPException(status_code=404, detail=detail)

    return _json(result, cache="no-store" if origin is not None else CACHE_CONTROL)


# --------------------------------------------------------------------------- #
#  після прильоту: найближчий вихід
# --------------------------------------------------------------------------- #
@router.get("/exits")
async def get_exits(iata: str) -> Response:
    """Виходи з терміналу (явні з config.json або виведені з графа)."""
    _pkg(iata)
    code = iata.upper()
    idx = ag.node_index(code)
    items = [{"node_id": n, "lat": idx[n]["lat"], "lon": idx[n]["lon"], "floor": idx[n].get("floor", 1)}
             for n in ag.exits(code)]
    return _json({"airport": code, "count": len(items), "exits": items})


@router.get("/exit-route")
async def get_exit_route(
    iata: str,
    src: str = Query(..., description="node_id або place_id (напр. гейт прильоту)"),
    accessible: bool = Query(False),
    origin: dict[str, Any] | None = Depends(_route_origin),
    lang: str = Query("en", pattern="^(en|uk|hu|de)$"),
) -> Response:
    """Маршрут до найближчого виходу — кнопка «до гейта» після прильоту стає «до виходу»."""
    _pkg(iata)
    code = iata.upper()
    if not ag.resolve(code, src):
        raise HTTPException(status_code=404, detail=f"Unknown start point '{src}'")
    if not ag.exits(code):
        raise HTTPException(status_code=404, detail=f"No terminal exits known for {code}")
    result = ag.route_to_exit(code, src, accessible=accessible, origin=origin, lang=lang)
    if result is None:
        raise HTTPException(status_code=404, detail="No route to an exit")
    return _json(result, cache="no-store" if origin is not None else CACHE_CONTROL)


# --------------------------------------------------------------------------- #
#  «де я?» за фото таблички — на карті цього аеропорту
# --------------------------------------------------------------------------- #
async def _photo(file: UploadFile) -> tuple[bytes, str]:
    blob = await file.read()
    if not blob:
        raise HTTPException(status_code=400, detail="Empty photo")
    return blob, file.content_type or "image/jpeg"


@router.post("/locate")
async def post_locate(
    iata: str,
    file: UploadFile = File(...),
    near: str | None = Query(None, description="Остання відома позиція (node_id) — для неоднозначних вивісок"),
) -> Response:
    """Фото → позиція на карті: {position|null, confidence, read_text, reason, candidates[]}."""
    from fastapi.concurrency import run_in_threadpool

    from app.ai import map_locate

    _pkg(iata)
    blob, mime = await _photo(file)
    result = await run_in_threadpool(map_locate.locate_on_map, blob, mime, iata, near)
    return _json(result, cache="no-store")


@router.post("/navigate")
async def post_navigate(
    iata: str,
    file: UploadFile = File(...),
    dest: str = Query(..., description="Куди: place_id / node_id / гейт (A12) / exit"),
    near: str | None = Query(None),
    accessible: bool = Query(False),
) -> Response:
    """Фото + ціль → позиція і маршрут від неї одним запитом (старт навігації, «я загубився»)."""
    from fastapi.concurrency import run_in_threadpool

    from app.ai import map_locate

    _pkg(iata)
    code = iata.upper()
    if dest != "exit" and not ag.resolve(code, dest):
        raise HTTPException(status_code=404, detail=f"Unknown destination '{dest}'")
    blob, mime = await _photo(file)
    result = await run_in_threadpool(map_locate.navigate, blob, mime, code, dest, near, accessible)
    return _json(result, cache="no-store")

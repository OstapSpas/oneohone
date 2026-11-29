"""GET /api/map — схематична карта термінала для фронтенду.

Дані генеруються офлайн скриптом `tools/build_map.py` і лежать у `data/map/`.
Рантайм лише віддає статику — жодних запитів до Overpass під час демо.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, HTTPException, Response

from app.config import DATA_DIR

router = APIRouter(prefix="/api/map", tags=["map"])

MAP_DIR: Path = DATA_DIR / "map"
AIRPORT = "BUD"

# одна доба: карта змінюється тільки після перегенерації
CACHE_CONTROL = "public, max-age=86400"


def _manifest_path(airport: str) -> Path:
    return MAP_DIR / f"{airport.lower()}.json"


def _svg_path(airport: str, floor: int) -> Path:
    return MAP_DIR / f"{airport.lower()}_{floor}.svg"


@lru_cache(maxsize=4)
def _read_manifest(airport: str) -> dict:
    path = _manifest_path(airport)
    if not path.exists():
        raise FileNotFoundError(str(path))
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def _missing(airport: str) -> HTTPException:
    return HTTPException(
        status_code=404,
        detail=(
            f"Карту для '{airport}' не згенеровано. "
            f"Запустіть: python tools/build_map.py"
        ),
    )


@router.get("/{airport}")
async def get_map(airport: str) -> Response:
    """Маніфест карти: проєкція, поверхи, шари, POI і вузли — одним запитом."""
    code = airport.upper()
    try:
        manifest = _read_manifest(code)
    except FileNotFoundError:
        raise _missing(code) from None

    return Response(
        content=json.dumps(manifest, ensure_ascii=False),
        media_type="application/json; charset=utf-8",
        headers={"Cache-Control": CACHE_CONTROL},
    )


@router.get("/{airport}/{floor}.svg")
async def get_floor_svg(airport: str, floor: int) -> Response:
    """Фон поверху як SVG у тих самих пікселях, що й маніфест."""
    code = airport.upper()
    path = _svg_path(code, floor)
    if not path.exists():
        raise _missing(code)

    return Response(
        content=path.read_text(encoding="utf-8"),
        media_type="image/svg+xml",
        headers={"Cache-Control": CACHE_CONTROL},
    )


@router.get("/{airport}/floors")
async def get_floors(airport: str) -> list[dict]:
    """Легкий список поверхів — коли фронту не потрібен увесь маніфест."""
    code = airport.upper()
    try:
        manifest = _read_manifest(code)
    except FileNotFoundError:
        raise _missing(code) from None
    return manifest.get("floors", [])


@router.get("/{airport}/basemap.json")
async def get_basemap_meta(airport: str) -> Response:
    """Метадані реальної карти: провайдер, bbox, масштаб, атрибуція."""
    code = airport.upper()
    path = MAP_DIR / "basemap.json"
    if not path.exists():
        raise HTTPException(
            status_code=404,
            detail="Реальну карту не завантажено. Запустіть: python tools/build_basemap.py",
        )
    return Response(
        content=path.read_text(encoding="utf-8"),
        media_type="application/json; charset=utf-8",
        headers={"Cache-Control": CACHE_CONTROL},
    )


@router.get("/{airport}/basemap.{ext}")
async def get_basemap_image(airport: str, ext: str) -> Response:
    """Сама карта аеропорту (супутник або вулиці), зшита з тайлів."""
    code = airport.upper()
    if ext not in {"jpg", "jpeg", "png"}:
        raise HTTPException(status_code=404, detail="Підтримуються лише jpg та png")

    media = "image/jpeg" if ext in {"jpg", "jpeg"} else "image/png"
    for candidate in (MAP_DIR / f"bud_basemap.{ext}", MAP_DIR / f"bud_basemap.jpg"):
        if candidate.exists():
            return Response(
                content=candidate.read_bytes(),
                media_type=media,
                headers={"Cache-Control": CACHE_CONTROL},
            )
    raise HTTPException(
        status_code=404,
        detail="Реальну карту не завантажено. Запустіть: python tools/build_basemap.py",
    )

"""/map/airports/{IATA}/{file} — data for the map page (backend/web/map/index.html, Front 2).

The page reads ./airports/{IATA}/config.json, building.geojson, indoor.geojson, osm_pois.json …
Files bundled next to the page win (BUD: Front 2's approved plan and walking network); for every
other airport — Madrid, airports built on demand — the same names are served from the backend's
map package data/airports/{IATA}/. Only these file names are served (no path traversal).
"""
from __future__ import annotations

import re

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app import config
from app.services import airport_graph as ag

router = APIRouter(prefix="/map/airports", tags=["map"])

FROM_PACKAGE = {"config.json", "building.geojson", "indoor.geojson", "osm_pois.json"}
_IATA = re.compile(r"^[A-Z]{3}$")
_NAME = re.compile(r"^[A-Za-z0-9_.-]+$")


@router.get("/{iata}/{name}")
async def map_asset(iata: str, name: str) -> FileResponse:
    iata = iata.upper()
    if not _IATA.match(iata) or not _NAME.match(name) or ".." in name:
        raise HTTPException(status_code=404, detail="Not found")
    bundled = config.WEB_DIR / "map" / "airports" / iata / name
    if bundled.is_file():
        return FileResponse(bundled)
    if name in FROM_PACKAGE and ag.package_available(iata):
        packaged = ag.airport_dir(iata) / name
        if packaged.is_file():
            return FileResponse(packaged, headers={"Cache-Control": "public, max-age=300"})
    raise HTTPException(status_code=404, detail=f"No map file '{name}' for {iata}")

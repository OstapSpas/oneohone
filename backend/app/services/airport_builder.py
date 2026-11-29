"""Build an airport's map package on demand (when a passenger is at an airport we have no map for).

The same three tools a developer runs by hand, in a background thread:
    tools/fetch_osm.py IATA --lat --lon --radius   (Overpass download, ~2 min)
    tools/build_airport_graph.py IATA --staple 300 (graph + floor plans, ~1 s)
    tools/build_signs_osm.py IATA                  (landmarks for photo positioning)

Which part of the airport: the LARGEST terminal building found in OSM near the airport's
reference point (big airports have terminals kilometres apart — Madrid T4 vs T1-T3 — and one
download covers one of them). No terminal in OSM -> the reference point itself.

One build at a time; state is in memory (a restart forgets failed attempts, a finished package
stays on disk). Disable with AUTO_BUILD_AIRPORTS=0.
"""
from __future__ import annotations

import logging
import math
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import httpx

from app import config
from app.services import airport_graph as ag
from app.services import data

log = logging.getLogger("airport_builder")

OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
USER_AGENT = "BUD-Buddy/1.0 (hackathon)"
TERMINAL_SEARCH_M = 5000
MIN_RADIUS_M, MAX_RADIUS_M, DEFAULT_RADIUS_M = 600, 1500, 1200
STAPLE_M = 300          # joins OSM corridor pieces with straight edges marked `inferred`
STEP_TIMEOUT_S = 600

_jobs: dict[str, dict] = {}
_lock = threading.Lock()
_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="airport-build")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def status(iata: str) -> dict:
    iata = iata.upper()
    if ag.package_available(iata):
        return {"iata": iata, "status": "ready"}
    with _lock:
        job = _jobs.get(iata)
        return dict(job) if job else {"iata": iata, "status": "none"}


def request(iata: str, rebuild: bool = False) -> dict:
    """Queue a build unless the package exists or a build is already queued/running."""
    iata = iata.upper()
    if not data.airport(iata):
        return {"iata": iata, "status": "unknown_airport"}
    if ag.package_available(iata) and not rebuild:
        return {"iata": iata, "status": "ready"}
    with _lock:
        job = _jobs.get(iata)
        if job and job["status"] in ("queued", "running"):
            return dict(job)
        _jobs[iata] = {"iata": iata, "status": "queued", "queued_at": _now(), "step": None, "message": None}
    _pool.submit(_run, iata)
    return status(iata)


def _set(iata: str, **changes) -> None:
    with _lock:
        _jobs[iata].update(changes)


def _bbox_area_and_centre(element: dict) -> tuple[float, float, float] | None:
    b = element.get("bounds")
    if not b:
        return None
    lat = (b["minlat"] + b["maxlat"]) / 2
    height = (b["maxlat"] - b["minlat"]) * 111_320
    width = (b["maxlon"] - b["minlon"]) * 111_320 * math.cos(math.radians(lat))
    return width * height, lat, (b["minlon"] + b["maxlon"]) / 2


def find_main_terminal(lat: float, lon: float) -> tuple[float, float, int, str] | None:
    """-> (lat, lon, radius_m, name) of the largest OSM terminal building near the airport."""
    query = (f'[out:json][timeout:60];(way(around:{TERMINAL_SEARCH_M},{lat},{lon})["aeroway"="terminal"];'
             f'relation(around:{TERMINAL_SEARCH_M},{lat},{lon})["aeroway"="terminal"];);out tags bb;')
    for mirror in OVERPASS_MIRRORS:
        try:
            r = httpx.post(mirror, data={"data": query}, headers={"User-Agent": USER_AGENT}, timeout=90)
            if r.status_code != 200:
                continue
            best = None
            for e in r.json().get("elements", []):
                box = _bbox_area_and_centre(e)
                if box and (best is None or box[0] > best[0][0]):
                    best = (box, (e.get("tags") or {}).get("name") or f"terminal {e['id']}")
            if not best:
                return None
            (area, t_lat, t_lon), name = best
            radius = int(min(MAX_RADIUS_M, max(MIN_RADIUS_M, math.sqrt(area) * 0.75 + 250)))
            return t_lat, t_lon, radius, name
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("terminal search via %s failed: %s", mirror, exc)
    return None


def _tool(*args: str) -> None:
    cmd = [sys.executable, str(config.BASE_DIR / "tools" / args[0]), *args[1:]]
    done = subprocess.run(cmd, cwd=config.BASE_DIR, capture_output=True, text=True, timeout=STEP_TIMEOUT_S)
    if done.returncode != 0:
        tail = (done.stderr or done.stdout).strip().splitlines()[-3:]
        raise RuntimeError(f"{args[0]} failed: {' / '.join(tail)}")


def _run(iata: str) -> None:
    _set(iata, status="running", started_at=_now(), step="find terminal")
    try:
        ref = data.airport(iata)
        found = find_main_terminal(ref["lat"], ref["lon"])
        lat, lon, radius, area_name = found or (ref["lat"], ref["lon"], DEFAULT_RADIUS_M, "airport reference point")
        _set(iata, area=area_name, centre=[round(lat, 5), round(lon, 5)], radius_m=radius, step="download OSM")
        _tool("fetch_osm.py", iata, "--lat", str(lat), "--lon", str(lon), "--radius", str(radius))
        _set(iata, step="build graph")
        _tool("build_airport_graph.py", iata, "--staple", str(STAPLE_M))
        _set(iata, step="landmarks")
        _tool("build_signs_osm.py", iata)
        ag.reload(iata)
        from app.ai import map_locate
        map_locate.map_signs.cache_clear()
        _set(iata, status="done", step=None, finished_at=_now())
        log.info("airport package %s built (%s, r=%s m)", iata, area_name, radius)
    except Exception as exc:  # noqa: BLE001 — a failed build must not take the server down
        log.warning("airport package %s failed: %s", iata, exc)
        _set(iata, status="failed", message=str(exc)[:300], finished_at=_now())

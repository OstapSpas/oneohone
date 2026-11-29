"""BUD Buddy — FastAPI application.

Запуск (з теки backend/):
    uvicorn app.main:app --reload --port 8000
Документація:
    http://127.0.0.1:8000/docs
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app import config
from app.models.schemas import Health
from app.routers import (
    ai,
    airport,
    airports,
    demo,
    flight,
    hotels,
    map as map_router,
    map_assets,
    places,
    push,
    route,
    ticket,
    transit,
)
from app.services import data, flights

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
# httpx на INFO пише повний URL запиту, а AviationStack приймає ключ у query (?access_key=)
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("bud")


@asynccontextmanager
async def lifespan(_: FastAPI):
    log.info(
        "BUD Buddy стартує | FLIGHT_MODE=%s | places=%d nodes=%d edges=%d",
        config.FLIGHT_MODE, len(data.places()), len(data.nodes()), len(data.edges()),
    )
    # DEMO_MODE: той самий годинник Будапешта, з яким записано демо-кеш (години роботи «зараз»)
    from app.ai import cache, demo_clock
    if cache.demo_mode():
        demo_clock.apply_for_demo()
    if config.FLIGHT_MODE != "live":
        await flights.get_flight("W62269")
    elif not (config.AERODATABOX_KEY or config.AVIATIONSTACK_KEY):
        log.warning("Live flight data is unavailable: no flight provider credentials configured")
    yield


app = FastAPI(
    title="BUD Buddy API",
    version="0.1.0",
    description=(
        "Аеропорт, який відповідає. Бекенд хакатон-проєкту BUD Buddy. "
        "Контракт — розділ 6 README."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins(),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- backend routers (свої префікси /api/...) ---
app.include_router(ticket.router)
app.include_router(flight.router)
app.include_router(demo.router)
app.include_router(places.router)
app.include_router(route.router)
app.include_router(map_router.router)
app.include_router(map_assets.router)   # before the /map static mount: package data for any airport
app.include_router(airport.router)
app.include_router(airports.router)
app.include_router(hotels.router)
app.include_router(transit.router)
app.include_router(push.router)

# --- AI module (routers/ai.py має шляхи без префікса: /chat /locate /rights /complaint) ---
app.include_router(ai.router, prefix="/api")

# --- статика: плани поверхів, MapLibre, сторінка карти ----------------------
# static/  -> /static/...   (plan_L1.png, vendor/maplibre-gl.js)
# web/map  -> /map/...      (сторінка карти для WebView)
config.STATIC_DIR.mkdir(parents=True, exist_ok=True)
app.mount(
    "/static",
    StaticFiles(directory=str(config.STATIC_DIR)),
    name="static",
)
map_dir = config.WEB_DIR / "map"
if map_dir.exists():
    app.mount("/map", StaticFiles(directory=str(map_dir), html=True), name="map")


@app.get("/", tags=["meta"])
async def root() -> dict:
    return {
        "name": "BUD Buddy API",
        "version": app.version,
        "mode": config.FLIGHT_MODE,
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", response_model=Health, tags=["meta"])
async def health() -> Health:
    from app.ai import llm, rag

    return Health(
        status="ok",
        mode=config.FLIGHT_MODE,
        places=len(data.places()),
        nodes=len(data.nodes()),
        edges=len(data.edges()),
        ai_mode="llm" if llm.available() else "fallback",
        knowledge=rag.stats().get("documents", 0),
    )


@app.exception_handler(flights.FlightNotFound)
async def flight_not_found(_: Request, exc: flights.FlightNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(flights.FlightProviderUnavailable)
async def flight_provider_unavailable(_: Request, exc: flights.FlightProviderUnavailable) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Ніколи не віддаємо голий 500 на сцені — зрозуміла помилка."""
    log.exception("Необроблена помилка: %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Внутрішня помилка сервера. Спробуйте ще раз."},
    )

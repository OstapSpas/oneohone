"""build_basemap.py — завантажує РЕАЛЬНУ карту аеропорту з тайлового провайдера.

Запуск (з теки backend/, потрібна мережа ОДИН раз):
    ./.venv/bin/python tools/build_basemap.py
    ./.venv/bin/python tools/build_basemap.py --provider esri_imagery --zoom 17 --span 2
    ./.venv/bin/python tools/build_basemap.py --provider osm --zoom 17

ЩО ЦЕ РОБИТЬ
------------
1. Бере центр термінала (BUD) і рахує, які тайли його покривають.
2. Завантажує сітку тайлів (2*span+1 у кожен бік) і ЗШИВАЄ їх в одну картинку.
3. Кешує кожен тайл у `data/map/tiles/`, тому повторний запуск без мережі
   теж працює (і демо ніколи не залежить від інтернету).
4. Пише `data/map/bud_basemap.jpg` + `data/map/basemap.json` з геоприв'язкою.

Результат — справжня карта аеропорту, а не малюнок. Рантайм її лише віддає:
`GET /api/map/BUD/basemap.jpg`.

⚠️ ЛІЦЕНЗІЇ — прочитайте перед зміною провайдера
------------------------------------------------
`osm` (tile.openstreetmap.org) — НЕ МОЖНА для цього скрипта. Офіційна політика
OSM Foundation прямо забороняє будь-яке попереднє завантаження тайлів:
> "Bulk downloading is any pre-emptive fetching of tiles other than those a user
>  is actively viewing... 'Pre-seeding' large areas or multiple zoom levels in
>  advance... Building tile archives... for later distribution."
> "Offline use is not permitted on tile.openstreetmap.org."
Тому скрипт відмовляється працювати з `osm` без явного --force-osm (для
локальних експериментів, не для демо).

`esri_imagery` — супутниковий знімок Esri/Maxar. Безкоштовно без ключа, але
потрібна видима атрибуція: "Esri, Maxar, Earthstar Geographics".
`esri_streets` — те саме, векторно-растровий стиль вулиць.

Для продакшену з правом на кешування — OpenFreeMap (vector, без лімітів) або
власний сервер. Для хакатон-демо Esri із атрибуцією — прийнятна практика.
"""
from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path
from typing import Any

import httpx
from PIL import Image

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
MAP_DIR = DATA_DIR / "map"
TILE_CACHE = MAP_DIR / "tiles"

# Центр термінала BUD (той самий, що в overpass.py)
BUD_LAT, BUD_LON = 47.4337, 19.2617

USER_AGENT = "BUD-Buddy/1.0 (hackathon demo; +https://github.com/)"

TILE_SIZE = 256

# --- провайдери -----------------------------------------------------------
# {z}/{x}/{y} підставляються; у esri порядок {z}/{y}/{x} — це не помилка.
PROVIDERS: dict[str, dict[str, Any]] = {
    "esri_imagery": {
        "url": (
            "https://server.arcgisonline.com/ArcGIS/rest/services/"
            "World_Imagery/MapServer/tile/{z}/{y}/{x}"
        ),
        "ext": ".jpg",
        "attribution": "Esri, Maxar, Earthstar Geographics",
        "max_zoom": 19,
        "offline_ok": True,
        "note": "Супутниковий знімок. Найкраще видно будівлю термінала й перони.",
    },
    "esri_streets": {
        "url": (
            "https://server.arcgisonline.com/ArcGIS/rest/services/"
            "World_Street_Map/MapServer/tile/{z}/{y}/{x}"
        ),
        "ext": ".jpg",
        "attribution": "Esri, HERE, Garmin, OpenStreetMap contributors",
        "max_zoom": 19,
        "offline_ok": True,
        "note": "Вулиці й підписи. Читабельніше для навігації пішки.",
    },
    "osm": {
        "url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        "ext": ".png",
        "attribution": "© OpenStreetMap contributors",
        "max_zoom": 19,
        "offline_ok": False,
        "note": (
            "ЗАБОРОНЕНО для попереднього завантаження політикою OSM Foundation. "
            "Лише для локальних експериментів з --force-osm."
        ),
    },
}

DEFAULT_PROVIDER = "esri_imagery"


# --- математика Web Mercator ---------------------------------------------


def deg2num(lat: float, lon: float, z: int) -> tuple[float, float]:
    """Широта/довгота -> дробові координати тайла."""
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n
    r = math.radians(lat)
    y = (1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * n
    return x, y


def num2lat(y: float, z: int) -> float:
    n = 2 ** z
    return math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y / n))))


def num2lon(x: float, z: int) -> float:
    return x / 2 ** z * 360.0 - 180.0


def meters_per_pixel(lat: float, z: int) -> float:
    """Справжній масштаб растру: метрів на піксель на даній широті."""
    return 156543.03392 * math.cos(math.radians(lat)) / 2 ** z


# --- завантаження ---------------------------------------------------------


def fetch_tile(
    client: httpx.Client,
    provider: dict[str, Any],
    z: int,
    x: int,
    y: int,
    *,
    offline: bool,
) -> Path | None:
    """Один тайл: спершу з кешу, потім з мережі. None = не вдалось."""
    TILE_CACHE.mkdir(parents=True, exist_ok=True)
    path = TILE_CACHE / f"z{z}_{x}_{y}{provider['ext']}"

    if path.exists() and path.stat().st_size > 500:
        return path
    if offline:
        return None

    url = provider["url"].format(z=z, x=x, y=y)
    try:
        response = client.get(url, timeout=25.0)
        response.raise_for_status()
        if len(response.content) < 500:
            print(f"    тайл {z}/{x}/{y}: замало байтів ({len(response.content)})")
            return None
        path.write_bytes(response.content)
        # ввічливість до провайдера — не бити паралельно
        time.sleep(0.12)
        return path
    except httpx.HTTPError as exc:
        print(f"    тайл {z}/{x}/{y}: {exc}")
        return None


def build(
    provider_name: str,
    zoom: int,
    span: int,
    lat: float,
    lon: float,
    *,
    offline: bool = False,
) -> dict[str, Any]:
    """Кадрує навколо точки (центр + фіксована сітка)."""
    cx, cy = deg2num(lat, lon, zoom)
    center_x, center_y = int(cx), int(cy)
    return _download_grid(
        provider_name, zoom,
        tx_min=center_x - span, tx_max=center_x + span,
        ty_min=center_y - span, ty_max=center_y + span,
        lat=lat, lon=lon, offline=offline, mode="center+span",
    )


def build_fit(
    provider_name: str,
    zoom: int,
    pad_m: float,
    *,
    offline: bool = False,
    place_file: str = "places.json",
) -> dict[str, Any]:
    """Кадрує за ФАКТИЧНИМИ межами POI (а не навколо однієї точки).

    Саме цей режим потрібен BUD: реальні гейти A1–A4 і B2–B4 рознесені
    географічно на ~300 м, тому кадр «центр ± span» їх не вміщає.
    """
    places = _load_places(place_file)
    pts = [(p["lat"], p["lon"]) for p in places if p.get("lat") and p.get("lon")]
    if not pts:
        raise SystemExit(f"У {place_file} немає жодної точки з lat/lon")

    mpp = meters_per_pixel(pts[0][0], zoom)
    pad_deg_lat = pad_m / 111320.0
    pad_deg_lon = pad_m / (111320.0 * math.cos(math.radians(pts[0][0])))

    south = min(p[0] for p in pts) - pad_deg_lat
    north = max(p[0] for p in pts) + pad_deg_lat
    west = min(p[1] for p in pts) - pad_deg_lon
    east = max(p[1] for p in pts) + pad_deg_lon

    x_min_f, y_max_f = deg2num(south, west, zoom)   # y росте вниз
    x_max_f, y_min_f = deg2num(north, east, zoom)

    tx_min, tx_max = int(math.floor(x_min_f)), int(math.floor(x_max_f))
    ty_min, ty_max = int(math.floor(y_min_f)), int(math.floor(y_max_f))

    tiles_x = tx_max - tx_min + 1
    tiles_y = ty_max - ty_min + 1
    if tiles_x * tiles_y > 400:
        raise SystemExit(
            f"Занадто велика площа: {tiles_x}x{tiles_y} тайлів. "
            f"Зменшіть zoom (зараз {zoom}) або pad."
        )

    print(
        f"Кадр за межами POI: {tiles_x}x{tiles_y} тайлів, "
        f"~{(east - west) * 111320 * math.cos(math.radians(pts[0][0])):.0f} x "
        f"{(north - south) * 111320:.0f} m"
    )
    # центр — геометричний центр реальних меж
    return _download_grid(
        provider_name, zoom,
        tx_min=tx_min, tx_max=tx_max, ty_min=ty_min, ty_max=ty_max,
        lat=(south + north) / 2, lon=(west + east) / 2,
        offline=offline, mode="fit-to-pois",
    )


def _load_places(name: str) -> list[dict[str, Any]]:
    path = DATA_DIR / name
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as f:
        return json.load(f).get("places", [])


def _download_grid(
    provider_name: str,
    zoom: int,
    *,
    tx_min: int,
    tx_max: int,
    ty_min: int,
    ty_max: int,
    lat: float,
    lon: float,
    offline: bool,
    mode: str,
) -> dict[str, Any]:
    provider = PROVIDERS[provider_name]

    grid_x = tx_max - tx_min + 1
    grid_y = ty_max - ty_min + 1
    canvas = Image.new("RGB", (TILE_SIZE * grid_x, TILE_SIZE * grid_y), "#eef1f5")

    fetched = 0
    missing: list[str] = []

    print(f"Провайдер: {provider_name} ({provider['attribution']})")
    print(f"Режим: {mode}   zoom={zoom}   сітка {grid_x}x{grid_y} тайлів")

    with httpx.Client(headers={"User-Agent": USER_AGENT}, follow_redirects=True) as client:
        for ty in range(ty_min, ty_max + 1):
            for tx in range(tx_min, tx_max + 1):
                path = fetch_tile(client, provider, zoom, tx, ty, offline=offline)
                if path is None:
                    missing.append(f"{zoom}/{tx}/{ty}")
                    continue
                try:
                    tile = Image.open(path).convert("RGB")
                except OSError as exc:
                    print(f"    тайл {zoom}/{tx}/{ty} не читається: {exc}")
                    missing.append(f"{zoom}/{tx}/{ty}")
                    continue
                canvas.paste(
                    tile,
                    ((tx - tx_min) * TILE_SIZE, (ty - ty_min) * TILE_SIZE),
                )
                fetched += 1

    if fetched == 0:
        raise SystemExit(
            "Жодного тайла не завантажено. Перевірте мережу або запустіть з кешем."
        )

    # --- геоприв'язка зшитої картинки ------------------------------------
    x0, y0 = tx_min, ty_min
    x1, y1 = tx_max + 1, ty_max + 1

    bbox = {
        "south": round(num2lat(y1, zoom), 6),
        "west": round(num2lon(x0, zoom), 6),
        "north": round(num2lat(y0, zoom), 6),
        "east": round(num2lon(x1, zoom), 6),
    }
    width_px, height_px = canvas.size

    MAP_DIR.mkdir(parents=True, exist_ok=True)
    if provider["ext"] == ".png":
        out_path = MAP_DIR / "bud_basemap.png"
    else:
        out_path = MAP_DIR / "bud_basemap.jpg"
    out_name = out_path.name

    if out_path.suffix == ".png":
        canvas.save(out_path, optimize=True)
    else:
        canvas.save(out_path, quality=86, optimize=True)

    meta: dict[str, Any] = {
        "provider": provider_name,
        "attribution": provider["attribution"],
        "license_note": provider["note"],
        "mode": mode,
        "zoom": zoom,
        "tile_size": TILE_SIZE,
        "grid": [grid_x, grid_y],
        "tile_range": {"x": [tx_min, tx_max], "y": [ty_min, ty_max]},
        "center": {"lat": round(lat, 6), "lon": round(lon, 6)},
        "image": out_name,
        "width_px": width_px,
        "height_px": height_px,
        "bbox": bbox,
        "meters_per_pixel": round(meters_per_pixel(lat, zoom), 4),
        "tiles_fetched": fetched,
        "tiles_missing": missing,
        "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    (MAP_DIR / "basemap.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"  тайлів: {fetched}/{grid_x * grid_y}"
          + (f" (відсутні: {len(missing)})" if missing else ""))
    print(f"  зображення: {out_name}  {width_px}x{height_px}  "
          f"{out_path.stat().st_size / 1024:.0f} KB")
    print(f"  bbox: S={bbox['south']} W={bbox['west']} "
          f"N={bbox['north']} E={bbox['east']}")
    print(f"  масштаб: {meta['meters_per_pixel']} м/px")
    print(f"  метадані: {MAP_DIR / 'basemap.json'}")
    return meta


# --- CLI ------------------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Завантажити реальну карту BUD")
    parser.add_argument(
        "--provider", default=DEFAULT_PROVIDER, choices=sorted(PROVIDERS),
        help=f"тайловий провайдер (типово {DEFAULT_PROVIDER})",
    )
    parser.add_argument("--zoom", type=int, default=17,
                        help="рівень деталізації (16-19; 17 ≈ 0.8 м/px)")
    parser.add_argument("--span", type=int, default=2,
                        help="скільки тайлів у кожен бік від центру (2 -> 5x5)")
    parser.add_argument("--fit", action="store_true",
                        help="кадрувати за реальними межами POI (рекомендовано)")
    parser.add_argument("--pad", type=float, default=120.0,
                        help="відступ навколо POI у метрах для --fit (типово 120)")
    parser.add_argument("--lat", type=float, default=BUD_LAT)
    parser.add_argument("--lon", type=float, default=BUD_LON)
    parser.add_argument("--offline", action="store_true",
                        help="працювати лише з кешу тайлів (без мережі)")
    parser.add_argument("--force-osm", action="store_true",
                        help="дозволити заборонений політикою OSM провайдер")
    args = parser.parse_args(argv)

    provider = PROVIDERS[args.provider]
    if not provider["offline_ok"] and not args.force_osm and not args.offline:
        raise SystemExit(
            f"Провайдер '{args.provider}' забороняє попереднє завантаження тайлів.\n"
            "Офіційна політика OSM Foundation: 'Offline use is not permitted on "
            "tile.openstreetmap.org'. Використайте esri_imagery/esri_streets "
            "або свідомо додайте --force-osm для локального експерименту."
        )

    if args.zoom > provider["max_zoom"]:
        raise SystemExit(f"{args.provider}: максимальний zoom = {provider['max_zoom']}")

    if args.fit:
        build_fit(
            args.provider, args.zoom, args.pad,
            offline=args.offline,
        )
    else:
        build(
            args.provider, args.zoom, args.span, args.lat, args.lon,
            offline=args.offline,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

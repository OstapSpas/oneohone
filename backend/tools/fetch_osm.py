"""tools/fetch_osm.py — вивантаження геоданих аеропорту з OpenStreetMap.

Запуск (з теки backend/):
    ./.venv/bin/python tools/fetch_osm.py BUD
    ./.venv/bin/python tools/fetch_osm.py BUD --offline     # з кешу
    ./.venv/bin/python tools/fetch_osm.py BUD --radius 1200

ЩО ЦЕ РОБИТЬ
------------
Один мережевий прохід -> повний пакет:

    data/airports/BUD/building.geojson     полігони терміналів (+ висота для 3D)
    data/airports/BUD/indoor.geojson       приміщення й зали по поверхах (level)
    data/airports/BUD/osm_pois.json        сирі точки: гейти, кафе, туалети, магазини...
    data/airports/BUD/osm_graph_raw.json   сирі indoor-коридори, ліфти, сходи
    data/airports/BUD/osm_cache.json       сирий відповідь Overpass (для --offline)

ВАЖЛИВО ПРО BUD (перевірено):
    Усупереч поширеній думці, BUD *має* в OSM поверхи: `level=0` (прибуття),
    `level=1` (відправлення), `level=2` (галерея SkyCourt), плюс ліфти
    `level=0;1;2` і сходи `level=0;1`. Тому граф проходів будується
    автоматично (див. tools/build_airport_graph.py).

Джерело: OpenStreetMap, ODbL 1.0. Атрибуція «© OpenStreetMap contributors»
обов'язкова на карті.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import AIRPORTS_DIR  # noqa: E402

# Центр термінала BUD; для іншого аеропорту — --lat/--lon
DEFAULT_LAT = 47.4337
DEFAULT_LON = 19.2617
DEFAULT_RADIUS = 900

USER_AGENT = "BUD-Buddy/1.0 (hackathon; contact: dev@budbuddy.local)"

# Дрібні запити надійніші за один великий: Overpass частіше віддає 502
QUERIES = {
    "buildings": """
        way(around:{r},{lat},{lon})["aeroway"="terminal"];
        way(around:{r},{lat},{lon})["building"="terminal"];
        relation(around:{r},{lat},{lon})["aeroway"="terminal"];
    """,
    "indoor": """
        way(around:{r},{lat},{lon})["indoor"];
        way(around:{r},{lat},{lon})["building:part"];
    """,
    "pois": """
        nwr(around:{r},{lat},{lon})["aeroway"="gate"];
        nwr(around:{r},{lat},{lon})["amenity"~"^(restaurant|cafe|fast_food|food_court|bar|pub|toilets|pharmacy|atm|bureau_de_change|left_luggage|clinic|first_aid|drinking_water|bench|bank|post_office)$"];
        nwr(around:{r},{lat},{lon})["shop"];
        nwr(around:{r},{lat},{lon})["tourism"~"^(information|hotel)$"];
        nwr(around:{r},{lat},{lon})["leisure"~"^(playground|lounge)$"];
        nwr(around:{r},{lat},{lon})["office"];
        nwr(around:{r},{lat},{lon})["public_transport"~"^(station|stop_position|platform)$"];
        nwr(around:{r},{lat},{lon})["railway"~"^(station|train|tram|subway)$"];
    """,
    "graph": """
        way(around:{r},{lat},{lon})["highway"~"^(footway|corridor|path|steps)$"];
        way(around:{r},{lat},{lon})["indoor"="corridor"];
        node(around:{r},{lat},{lon})["highway"="elevator"];
        way(around:{r},{lat},{lon})["highway"="elevator"];
        nwr(around:{r},{lat},{lon})["entrance"];
        nwr(around:{r},{lat},{lon})["door"];
    """,
}

OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]


def airport_dir(iata: str) -> Path:
    d = AIRPORTS_DIR / iata.upper()
    d.mkdir(parents=True, exist_ok=True)
    return d


def overpass(body: str, cache_file: Path, offline: bool) -> dict[str, Any]:
    """POST до Overpass із перебором дзеркал; кеш на диск для --offline."""
    query = f"[out:json][timeout:180];\n({body.strip()}\n);\nout geom tags;"

    if offline:
        if not cache_file.exists():
            raise SystemExit(
                f"немає кешу {cache_file.name}; запустіть без --offline"
            )
        with cache_file.open(encoding="utf-8") as f:
            return json.load(f)

    import httpx

    headers = {"User-Agent": USER_AGENT}
    last: Exception | None = None

    for mirror in OVERPASS_MIRRORS:
        for attempt in range(2):
            try:
                with httpx.Client(
                    timeout=180.0, headers=headers, follow_redirects=True
                ) as client:
                    resp = client.post(mirror, data={"data": query})
                    if resp.status_code in (429, 502, 503, 504):
                        last = RuntimeError(f"{mirror} -> HTTP {resp.status_code}")
                        print(f"    {mirror}: HTTP {resp.status_code}, повтор...")
                        time.sleep(4 * (attempt + 1))
                        continue
                    resp.raise_for_status()
                    data = resp.json()
                    cache_file.write_text(
                        json.dumps(data, ensure_ascii=False), encoding="utf-8"
                    )
                    return data
            except (httpx.HTTPError, ValueError) as exc:
                last = exc
                time.sleep(3)

    raise RuntimeError(f"Overpass недоступний: {last}")


# --- перетворення ---------------------------------------------------------


def _levels(raw: str | None) -> list[int]:
    """`"1"` -> [1], `"0;1"` -> [0, 1], `"-1"` -> [-1]. Сміття ігноруємо."""
    if not raw:
        return []
    out: list[int] = []
    for part in str(raw).replace(",", ";").split(";"):
        part = part.strip()
        if not part:
            continue
        try:
            value = int(float(part))
        except ValueError:
            continue
        if value not in out:
            out.append(value)
    return out


def _ring(geometry: list[dict[str, float]]) -> list[list[float]]:
    """[[lat,lon],...] -> замкнене кільце GeoJSON [[lon,lat],...]."""
    ring = [[p["lon"], p["lat"]] for p in geometry]
    if ring and ring[0] != ring[-1]:
        ring.append(ring[0])
    return ring


def _height(tags: dict[str, str]) -> float:
    """Висота будівлі для fill-extrusion: явна -> levels*4.2 -> типова."""
    try:
        if tags.get("height"):
            return float(str(tags["height"]).replace("m", "").strip())
    except ValueError:
        pass
    levels = tags.get("building:levels")
    if levels:
        try:
            parts = [float(x) for x in str(levels).replace(",", ";").split(";") if x.strip()]
            if parts:
                return max(parts) * 4.2
        except ValueError:
            pass
    return 18.0


def buildings_to_geojson(data: dict[str, Any]) -> dict[str, Any]:
    features: list[dict[str, Any]] = []
    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        if el.get("type") == "way" and el.get("geometry"):
            geom = {"type": "Polygon", "coordinates": [_ring(el["geometry"])]}
        elif el.get("type") == "relation" and el.get("members"):
            rings = [
                _ring(m["geometry"])
                for m in el["members"]
                if m.get("role") == "outer" and m.get("geometry")
            ]
            if not rings:
                continue
            geom = {"type": "Polygon", "coordinates": rings}
        else:
            continue

        features.append(
            {
                "type": "Feature",
                "geometry": geom,
                "properties": {
                    "osm_id": el["id"],
                    "name": tags.get("name") or tags.get("name:en") or "",
                    "height": _height(tags),
                    "levels": tags.get("building:levels"),
                    "aeroway": tags.get("aeroway"),
                },
            }
        )
    return {"type": "FeatureCollection", "features": features}


def indoor_to_geojson(data: dict[str, Any]) -> dict[str, Any]:
    """Приміщення й зали з `level` — окремий шар для 3D-меблювання поверхів.

    `level` в OSM — рядок і може бути списком (`"0;1"`). Додаємо числове `floor`
    (перший поверх), щоб фронт міг фільтрувати одним `['==', ['get','floor'], n]`.
    """
    features: list[dict[str, Any]] = []
    for el in data.get("elements", []):
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        tags = el.get("tags") or {}
        levels = _levels(tags.get("level"))
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Polygon", "coordinates": [_ring(el["geometry"])]},
                "properties": {
                    "osm_id": el["id"],
                    "name": tags.get("name") or tags.get("name:en") or "",
                    "level": tags.get("level"),
                    "floor": levels[0] if levels else 0,
                    "levels": levels,
                    "indoor": tags.get("indoor"),
                    "room": tags.get("room"),
                    "shop": tags.get("shop"),
                    "amenity": tags.get("amenity"),
                    "ref": tags.get("ref"),
                    "height": _height(tags),
                },
            }
        )
    return {"type": "FeatureCollection", "features": features}


CATEGORY_MAP = {
    "restaurant": "food",
    "fast_food": "food",
    "food_court": "food",
    "bar": "food",
    "pub": "food",
    "cafe": "cafe",
    "toilets": "toilet",
    "pharmacy": "pharmacy",
    "atm": "atm",
    "bank": "atm",
    "bureau_de_change": "atm",
    "information": "info",
    "left_luggage": "luggage_storage",
    "clinic": "medical",
    "first_aid": "medical",
    "drinking_water": "seating",
    "bench": "seating",
    "playground": "seating",
    "lounge": "seating",
    "post_office": "info",
}


def pois(data: dict[str, Any]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()

    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        center = el.get("center") or {}
        lat = el.get("lat") or center.get("lat")
        lon = el.get("lon") or center.get("lon")

        if el.get("type") == "way" and el.get("geometry") and lat is None:
            pts = el["geometry"]
            lat = sum(p["lat"] for p in pts) / len(pts)
            lon = sum(p["lon"] for p in pts) / len(pts)
        if lat is None or lon is None:
            continue

        key = (el.get("type", "node"), el["id"])
        if key in seen:
            continue

        if tags.get("aeroway") == "gate":
            category = "gate"
            # номер гейта зазвичай у `ref`, іноді в `name`
            name = tags.get("ref") or tags.get("name") or f"Gate {el['id']}"
        elif tags.get("shop"):
            category = "shop"
            name = tags.get("name") or tags.get("name:en") or tags.get("shop", "Shop")
        elif tags.get("tourism") == "information":
            category = "info"
            name = tags.get("name") or "Information"
        elif tags.get("tourism") == "hotel":
            category = "hotel"
            name = tags.get("name") or "Hotel"
        elif tags.get("amenity"):
            category = CATEGORY_MAP.get(tags["amenity"], "other")
            name = tags.get("name") or tags.get("name:en") or tags["amenity"]
        elif tags.get("leisure") or tags.get("office"):
            category = "other"
            name = tags.get("name") or ""
        else:
            continue

        seen.add(key)
        out.append(
            {
                "osm_id": el["id"],
                "osm_type": el.get("type", "node"),
                "name": name,
                "category": category,
                "lat": round(lat, 7),
                "lon": round(lon, 7),
                "level": tags.get("level"),
                "ref": tags.get("ref"),
                "hours": tags.get("opening_hours"),
                "website": tags.get("website"),
                "wheelchair": tags.get("wheelchair"),
                "source": "OSM",
            }
        )

    out.sort(key=lambda p: (p["category"], p["name"]))
    return out


def graph_raw(data: dict[str, Any]) -> dict[str, Any]:
    """Сирі indoor-коридори, сходи, ліфти, входи — вхід для побудови графа."""
    ways = []
    nodes = []
    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        if el.get("type") == "way" and el.get("geometry"):
            ways.append(
                {
                    "osm_id": el["id"],
                    "highway": tags.get("highway"),
                    "indoor": tags.get("indoor"),
                    "level": tags.get("level"),
                    "levels": tags.get("level"),
                    "name": tags.get("name"),
                    "geometry": [[p["lat"], p["lon"]] for p in el["geometry"]],
                }
            )
        elif el.get("type") == "node":
            nodes.append(
                {
                    "osm_id": el["id"],
                    "lat": el["lat"],
                    "lon": el["lon"],
                    "highway": tags.get("highway"),
                    "entrance": tags.get("entrance"),
                    "door": tags.get("door"),
                    "level": tags.get("level"),
                    "name": tags.get("name"),
                    "wheelchair": tags.get("wheelchair"),
                }
            )
    return {"ways": ways, "nodes": nodes}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Вивантажити геодані аеропорту з OSM")
    p.add_argument("iata", nargs="?", default="BUD")
    p.add_argument("--lat", type=float, default=DEFAULT_LAT)
    p.add_argument("--lon", type=float, default=DEFAULT_LON)
    p.add_argument("--radius", type=int, default=DEFAULT_RADIUS)
    p.add_argument("--offline", action="store_true", help="взяти кеш, без мережі")
    args = p.parse_args(argv)

    out_dir = airport_dir(args.iata)
    params = {"lat": args.lat, "lon": args.lon, "r": args.radius}

    print(f"OSM :: {args.iata.upper()}  центр {args.lat},{args.lon}  R={args.radius} m")
    results: dict[str, dict[str, Any]] = {}

    for name, body in QUERIES.items():
        print(f"  запит: {name}")
        results[name] = overpass(
            body.format(**params), out_dir / f"osm_cache_{name}.json", args.offline
        )
        print(f"    елементів: {len(results[name].get('elements', []))}")

    # 1. будівлі
    b = buildings_to_geojson(results["buildings"])
    (out_dir / "building.geojson").write_text(
        json.dumps(b, ensure_ascii=False), encoding="utf-8"
    )
    print(f"  building.geojson   {len(b['features'])} полігонів")

    # 2. приміщення по поверхах
    ind = indoor_to_geojson(results["indoor"])
    (out_dir / "indoor.geojson").write_text(
        json.dumps(ind, ensure_ascii=False), encoding="utf-8"
    )
    levels = sorted(
        {f["properties"]["level"] for f in ind["features"] if f["properties"]["level"]}
    )
    print(f"  indoor.geojson     {len(ind['features'])} приміщень, поверхи: {levels}")

    # 3. POI
    poi_list = pois(results["pois"])
    (out_dir / "osm_pois.json").write_text(
        json.dumps(
            {
                "_comment": "Сирі POI з OSM. Чернетка: звірити й злити в places.json.",
                "generated_by": "tools/fetch_osm.py",
                "source": "OpenStreetMap (ODbL)",
                "items": poi_list,
            },
            ensure_ascii=False,
            indent=1,
        ),
        encoding="utf-8",
    )
    by_cat: dict[str, int] = {}
    for item in poi_list:
        by_cat[item["category"]] = by_cat.get(item["category"], 0) + 1
    gates = sorted({i["name"] for i in poi_list if i["category"] == "gate"})
    print(f"  osm_pois.json      {len(poi_list)} точок")
    print(f"    за категоріями: {by_cat}")
    if gates:
        print(f"    гейти: {', '.join(gates[:24])}{' ...' if len(gates) > 24 else ''}")

    # 4. сировина для графа
    g = graph_raw(results["graph"])
    (out_dir / "osm_graph_raw.json").write_text(
        json.dumps(g, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    with_level = sum(1 for w in g["ways"] if w["level"])
    elevators = sum(1 for n in g["nodes"] if n["highway"] == "elevator") + sum(
        1 for w in g["ways"] if w["highway"] == "elevator"
    )
    entrances = sum(1 for n in g["nodes"] if n["entrance"] or n["door"])
    print(f"  osm_graph_raw.json {len(g['ways'])} ліній ({with_level} з level), "
          f"{elevators} ліфтів, {entrances} входів/дверей")

    print(f"\nГотово -> {out_dir.relative_to(BACKEND_DIR)}")
    print("Далі: ./.venv/bin/python tools/build_airport_graph.py", args.iata.upper())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

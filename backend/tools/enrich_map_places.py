"""Opening hours and bud.hu links for places on the OSM map -> data/airports/BUD/venue_info.json

OSM rarely has opening hours; bud.hu has them for its 54 venues (app/ai/knowledge/bud_venues.json:
name, area, weekly hours, url). A venue is attached to a map place only when ALL hold:
  * same category family (bud.hu restaurant -> food/cafe, shop -> shop) and same brand word;
  * the words of one name are contained in the other ("Heinemann Duty Free" in "Heinemann
    Duty Free - SkyCourt"; "Heinemann Sunglasses Sport" is NOT the duty-free shop);
  * the map place is unique — or, among same-brand places, clearly the closest (1.5x) to the
    venue's bud.hu area (OSM polygons for SkyCourt / Terminal 2A / 2B / Pier 1);
  * one map place gets one venue: competing venues are decided by area the same way, else none.
No fuzzy similarity. Unmatched venues are printed.

Run:  python tools/enrich_map_places.py BUD
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(BACKEND / "tools"))

from link_curated_places import brand  # noqa: E402

from app.ai.vision import normalize  # noqa: E402
from app.services import airport_graph as ag  # noqa: E402
from app.services.geo import haversine_m  # noqa: E402

VENUES = BACKEND / "app" / "ai" / "knowledge" / "bud_venues.json"
FAMILY = {"restaurant": {"food", "cafe"}, "shop": {"shop"}}
AREA_POLYGON = {"BUD": {"SkyCourt": "T2 SkyCourt 2-galéria szint", "Terminal 2A": "T2A 2-galéria szint",
                        "Terminal 2B": "T2B 2-galéria szint", "Pier 1": "T2 - 1. móló"}}
FILLER = {"AND", "THE", "OF", "TERMINAL", "SKYCOURT", "PIER", "HALL", "ARRIVALS", "DEPARTURE", "DEPARTURES",
          "2A", "2B", "T2A", "T2B", "1"}
CLEAR_MARGIN = 1.5


def words(name: str) -> set[str]:
    out = set()
    for w in re.split(r"[^A-Z0-9]+", normalize(name)):
        if w and w not in FILLER:
            out.add(w[:-1] if len(w) > 3 and w.endswith("S") else w)    # flights ~ flight
    return out


def _centroid(geometry: dict) -> tuple[float, float]:
    ring = geometry["coordinates"][0] if geometry["type"] == "Polygon" else geometry["coordinates"][0][0]
    return sum(p[1] for p in ring) / len(ring), sum(p[0] for p in ring) / len(ring)


def _closest(point: tuple[float, float] | None, items: list, coords) -> object | None:
    """The item clearly closest to `point` (CLEAR_MARGIN), else None."""
    if point is None or not items:
        return None
    ranked = sorted(items, key=lambda it: haversine_m(point[0], point[1], *coords(it)))
    if len(ranked) == 1:
        return ranked[0]
    d0 = haversine_m(point[0], point[1], *coords(ranked[0]))
    d1 = haversine_m(point[0], point[1], *coords(ranked[1]))
    return ranked[0] if d0 * CLEAR_MARGIN < d1 else None


def build(iata: str) -> dict:
    raw = json.loads(VENUES.read_text(encoding="utf-8"))
    venues = raw.get("venues", raw) if isinstance(raw, dict) else raw
    osm = ag.places(iata)
    indoor = json.loads((ag.airport_dir(iata) / "indoor.geojson").read_text(encoding="utf-8"))
    polygons = {f["properties"]["name"]: _centroid(f["geometry"]) for f in indoor["features"]
                if f["properties"].get("name")}
    area_point = {a: polygons.get(p) for a, p in AREA_POLYGON.get(iata, {}).items()}

    claims: dict[str, list[tuple[dict, str]]] = {}
    unmatched = []
    for v in venues:
        b, vw = brand(v["name"]), words(v["name"])
        same = [o for o in osm if o.get("category") in FAMILY.get(v["kind"], set()) and b
                and brand(o.get("name") or "") == b and (words(o["name"]) <= vw or vw <= words(o["name"]))]
        pick, rule = None, ""
        if len(same) == 1:
            pick, rule = same[0], "unique brand on the map"
        elif same:
            pick = _closest(area_point.get(v["area"]), same, lambda o: (o["lat"], o["lon"]))
            rule = f"closest to bud.hu area {v['area']}"
        if pick:
            claims.setdefault(pick["id"], []).append((v, rule))
        else:
            unmatched.append((v["name"], v["area"], len(same)))

    info = {}
    for osm_id, cands in claims.items():
        place = ag.place_index(iata)[osm_id]
        if len(cands) == 1:
            v, rule = cands[0]
        else:
            winner = _closest((place["lat"], place["lon"]), cands, lambda c: area_point.get(c[0]["area"]) or (0, 0))
            if not winner:
                unmatched += [(c[0]["name"], c[0]["area"], "competes for the same map place") for c in cands]
                continue
            v, rule = winner
            rule += f"; won over {[c[0]['name'] for c in cands if c is not winner]}"
            unmatched += [(c[0]["name"], c[0]["area"], f"lost {place['name']} to {v['name']}")
                          for c in cands if c is not winner]
        info[osm_id] = {"budhu_name": v["name"], "area": v["area"], "hours": v.get("hours"), "url": v.get("url"),
                        "rule": rule, "osm_name": place["name"]}
    for name, area, why in unmatched:
        print(f"  no map place: {name[:34]:34} {area:12} ({why})")
    return info


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("iata", nargs="?", default="BUD")
    iata = p.parse_args().iata.upper()
    info = build(iata)
    path = ag.airport_dir(iata) / "venue_info.json"
    path.write_text(json.dumps({"_comment": "Generated by tools/enrich_map_places.py: OSM place id -> bud.hu "
                                            "venue (weekly hours, url).", "venues": info},
                               ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for osm_id, v in info.items():
        print(f"  {v['osm_name'][:26]:26} <- {v['budhu_name'][:34]:34} ({v['rule'][:60]})")
    print(f"{path}: {len(info)} map places with bud.hu hours")


if __name__ == "__main__":
    main()

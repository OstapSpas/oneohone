"""python scripts/fetch_osm.py BUD"""
import json, sys, pathlib, requests

IATA = sys.argv[1] if len(sys.argv) > 1 else "BUD"
OUT = pathlib.Path(__file__).resolve().parent.parent / "map" / "airports" / IATA
OUT.mkdir(parents=True, exist_ok=True)
URL = "https://overpass-api.de/api/interpreter"
HEADERS = {"User-Agent": "hackathon-airport-app/0.1"}

def overpass(q: str) -> dict:
    r = requests.post(URL, data={"data": q}, headers=HEADERS, timeout=120)
    r.raise_for_status()
    return r.json()

AREA = f'area["iata"="{IATA}"]["aeroway"="aerodrome"]->.a;'

# 1) Будівлі терміналів
b = overpass(f"""[out:json][timeout:90];{AREA}
(way(area.a)["aeroway"="terminal"]; way(area.a)["building"="terminal"];);
out geom tags;""")

features = []
for el in b["elements"]:
    if el["type"] != "way" or "geometry" not in el:
        continue
    ring = [[p["lon"], p["lat"]] for p in el["geometry"]]
    if ring[0] != ring[-1]:
        ring.append(ring[0])
    tags = el.get("tags", {})
    height = float(tags.get("height", 0) or 0) or float(tags.get("building:levels", 0) or 0) * 5 or 18
    features.append({"type": "Feature",
                     "geometry": {"type": "Polygon", "coordinates": [ring]},
                     "properties": {"osm_id": el["id"], "name": tags.get("name", ""), "height": height}})
(OUT / "building.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": features}))
print(f"building: {len(features)} polygons")
# Примітка: термінали-мультиполігони (relation) тут пропущені — для BUD вистачає way; за потреби доробити.

# 2) Точки (заклади, гейти, сервіси)
CATEGORY = {
    "restaurant": "food", "fast_food": "food", "food_court": "food", "cafe": "cafe", "bar": "food",
    "toilets": "toilet", "pharmacy": "pharmacy", "atm": "atm", "bureau_de_change": "atm",
    "information": "info", "left_luggage": "luggage_storage", "clinic": "medical", "first_aid": "medical",
}
p = overpass(f"""[out:json][timeout:90];{AREA}
(
  nwr(area.a)["aeroway"="gate"];
  nwr(area.a)["amenity"~"^(restaurant|cafe|fast_food|food_court|bar|toilets|pharmacy|atm|bureau_de_change|left_luggage|clinic|first_aid)$"];
  nwr(area.a)["tourism"="information"];
  nwr(area.a)["shop"];
);
out center tags;""")

pois = []
for el in p["elements"]:
    t = el.get("tags", {})
    lat = el.get("lat") or el.get("center", {}).get("lat")
    lon = el.get("lon") or el.get("center", {}).get("lon")
    if lat is None:
        continue
    if t.get("aeroway") == "gate":
        cat, name = "gate", t.get("ref") or t.get("name", "Gate")
    elif "shop" in t:
        cat, name = "shop", t.get("name", "Shop")
    elif t.get("tourism") == "information":
        cat, name = "info", t.get("name", "Information")
    else:
        cat, name = CATEGORY.get(t.get("amenity"), "other"), t.get("name", t.get("amenity", ""))
    pois.append({"osm_id": el["id"], "osm_type": el["type"], "name": name, "category": cat, "lat": lat, "lon": lon,
                 "floor_tag": t.get("level"), "repeat_on": t.get("repeat_on"), "hours": t.get("opening_hours")})
(OUT / "osm_pois.json").write_text(json.dumps(pois, ensure_ascii=False, indent=1))
print(f"pois: {len(pois)}")

# Preserve mapped indoor areas and polygonal shops/services as real geometry.
# Only closed ways are exported as polygons; open ways are not fabricated into
# rooms. Floor tags remain the original OSM strings, including repeat_on.
indoor = overpass(f"""[out:json][timeout:90];{AREA}
(
  way(area.a)["indoor"~"^(room|area)$"];
  way(area.a)["shop"];
  way(area.a)["amenity"~"^(restaurant|cafe|fast_food|food_court|bar|toilets|pharmacy|atm|bureau_de_change|left_luggage|clinic|first_aid)$"];
  way(area.a)["tourism"="information"];
);
out geom tags;""")

def indoor_features(elements):
    result = []
    for el in elements:
        tags = el.get("tags", {})
        geometry = el.get("geometry", [])
        if el.get("type") != "way" or len(geometry) < 4 or geometry[0] != geometry[-1] or tags.get("area") == "no":
            continue
        if not (tags.get("indoor") in ("room", "area") or "shop" in tags or tags.get("amenity") in CATEGORY or tags.get("tourism") == "information"):
            continue
        result.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[p["lon"], p["lat"]] for p in geometry]]},
                       "properties": {"osm_id": el["id"], "osm_type": "way", "name": tags.get("name", ""),
                                      "indoor": tags.get("indoor"), "shop": tags.get("shop"),
                                      "amenity": tags.get("amenity"), "level": tags.get("level"), "repeat_on": tags.get("repeat_on")}})
    return result

indoor_polygons = indoor_features(indoor["elements"])
(OUT / "indoor.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": indoor_polygons}, ensure_ascii=False))
print(f"indoor/shop/service polygons: {len(indoor_polygons)}")

# Circulation features retain their mapped lines/points and original level tags.
circulation = overpass(f"""[out:json][timeout:90];{AREA}
(
  nwr(area.a)["indoor"~"^(corridor|wall)$"];
  way(area.a)["highway"="corridor"];
  way(area.a)["highway"="footway"]["indoor"];
  nwr(area.a)["highway"~"^(steps|elevator)$"];
  nwr(area.a)["conveying"];
  nwr(area.a)["barrier"="wall"];
);
out geom tags;""")

def circulation_features(elements):
    result = []
    for el in elements:
        t = el.get("tags", {})
        highway = t.get("highway")
        if highway == "elevator": kind = "elevator"
        elif highway == "steps": kind = "escalator" if t.get("conveying") not in (None, "no") else "stairs"
        elif t.get("indoor") == "wall" or t.get("barrier") == "wall": kind = "wall"
        elif t.get("indoor") == "corridor" or highway == "corridor" or (highway == "footway" and t.get("indoor")): kind = "corridor"
        else: continue
        if el.get("type") == "node" and "lat" in el and "lon" in el:
            geometry = {"type": "Point", "coordinates": [el["lon"], el["lat"]]}
        elif el.get("type") == "way" and len(el.get("geometry", [])) >= 2:
            geometry = {"type": "LineString", "coordinates": [[p["lon"], p["lat"]] for p in el["geometry"]]}
        else: continue
        result.append({"type": "Feature", "geometry": geometry, "properties": {"osm_id": el["id"], "osm_type": el["type"], "kind": kind, "name": t.get("name", ""), "level": t.get("level"), "repeat_on": t.get("repeat_on"), "conveying": t.get("conveying")}})
    return result

circulation_data = circulation_features(circulation["elements"])
(OUT / "circulation.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": circulation_data}, ensure_ascii=False))
print(f"mapped circulation features: {len(circulation_data)}")

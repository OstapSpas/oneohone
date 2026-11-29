import json
import re
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

from app.services import airport_graph as ag
from app.services import data
from app.services.geo import haversine_m

IATA = "BUD"
MAX_DISTANCE_M = 80
FACILITY_CATEGORIES = {"toilet", "atm", "info"}
NEVER_MATCH_WORDS = ["shuttle", "minibus"]


def normalize(name):
    text = (name or "").lower()
    text = text.replace("’", "").replace("'", "").replace("&", " ")
    text = re.sub(r"-\s*skycourt", " ", text)
    text = re.sub(r"\b(2a|2b|kitchen)\b", " ", text)
    return re.sub(r"[^a-z0-9]", "", text)


def center(points):
    lat = sum(p["lat"] for p in points) / len(points)
    lon = sum(p["lon"] for p in points) / len(points)
    return {"lat": lat, "lon": lon}


def area_anchors():
    venues = ag.venue_info(IATA)
    index = ag.place_index(IATA)
    anchors = {}
    for key, area in [("skycourt", "SkyCourt"), ("2a", "Terminal 2A"), ("2b", "Terminal 2B")]:
        points = [index[pid] for pid, venue in venues.items() if venue.get("area") == area and pid in index]
        if points:
            anchors[key] = center(points)
    for key, letter in [("pier a", "A"), ("pier b", "B")]:
        gates = [p for p in ag.places(IATA) if p["category"] == "gate" and re.fullmatch(letter + r"\d", p["name"])]
        if gates:
            anchors[key] = center(gates)
    return anchors


def area_of(curated):
    name = curated["name"].lower()
    for key in ["pier a", "pier b", "skycourt", "2a", "2b"]:
        if key in name:
            return key
    return None


def distance(a, b):
    return haversine_m(a["lat"], a["lon"], b["lat"], b["lon"])


def has_coordinates(place):
    return place.get("lat") is not None and place.get("lon") is not None


def match_by_name(curated, map_places):
    key = normalize(curated["name"])
    found = [p for p in map_places if key and normalize(p.get("name")) == key]
    if has_coordinates(curated):
        found = [p for p in found if distance(curated, p) < MAX_DISTANCE_M]
    same_zone = [p for p in found if p.get("zone") == curated.get("zone")]
    if len(same_zone) == 1:
        return same_zone[0], "same normalized name, same zone"
    if len(found) == 1:
        return found[0], f"same normalized name (zone on the map: {found[0]['zone']})"
    return None, None


def is_allowed_facility(place):
    name = (place.get("name") or "").lower()
    return not any(word in name for word in NEVER_MATCH_WORDS)


def match_facility(curated, map_places, anchors):
    if curated.get("category") not in FACILITY_CATEGORIES:
        return None, None
    area = area_of(curated)
    anchor = anchors.get(area)
    if anchor is None:
        return None, None
    candidates = []
    for place in map_places:
        if place["category"] != curated["category"] or place["zone"] != curated["zone"]:
            continue
        if not is_allowed_facility(place):
            continue
        meters = distance(anchor, place)
        if meters < MAX_DISTANCE_M:
            candidates.append((meters, place["id"], place))
    if not candidates:
        return None, None
    meters, _, place = min(candidates)
    return place, f"nearest {curated['category']} to {area}, same zone, {round(meters)} m"


def main():
    path = ag.airport_dir(IATA) / "curated_links.json"
    saved = json.loads(path.read_text(encoding="utf-8"))
    links = saved["links"]
    map_places = ag.places(IATA)
    anchors = area_anchors()
    unmatched = []
    for curated in data.places():
        if curated["category"] == "gate" or curated["id"] in links:
            continue
        place, rule = match_by_name(curated, map_places)
        if place is None:
            place, rule = match_facility(curated, map_places, anchors)
        if place is None:
            unmatched.append(curated)
            continue
        links[curated["id"]] = {"osm_place_id": place["id"], "rule": rule, "osm_name": place["name"]}
        print(f"  link: {curated['id']} -> {place['id']} ({place['name']}): {rule}")
    path.write_text(json.dumps(saved, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{path}: {len(links)} links")
    print("No match on the map:")
    for curated in unmatched:
        print(f"  {curated['id']}: {curated['name']} ({curated['zone']}, floor {curated['floor']})")


if __name__ == "__main__":
    main()

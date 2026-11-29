import json
import sys
from pathlib import Path

import networkx as nx

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

from app.services import airport_graph as ag
from app.services.geo import haversine_m

IATA = "BUD"
CHECKPOINT_RADIUS_M = 60


def area_center(geometry):
    ring = geometry["coordinates"]
    while isinstance(ring[0][0], list):
        ring = ring[0]
    lon = sum(point[0] for point in ring) / len(ring)
    lat = sum(point[1] for point in ring) / len(ring)
    return lat, lon


def checkpoints():
    found = {"security": [], "passport": []}
    for feature in (ag._read(IATA, "indoor.geojson") or {}).get("features", []):
        props = feature["properties"]
        name = (props.get("name") or "").lower()
        if "passport" in name:
            kind = "passport"
        elif "security" in name:
            kind = "security"
        else:
            continue
        lat, lon = area_center(feature["geometry"])
        levels = props.get("levels") or [props.get("floor")]
        found[kind].append({"lat": lat, "lon": lon, "levels": levels, "name": props.get("name")})
    return found


def control_kind(a, b):
    zones = {a["zone"], b["zone"]}
    if "landside" in zones:
        return "security"
    return "passport"


def checkpoint_distance(a, b, points):
    best = float("inf")
    for point in points:
        if a["floor"] not in point["levels"] and b["floor"] not in point["levels"]:
            continue
        for node in (a, b):
            best = min(best, haversine_m(node["lat"], node["lon"], point["lat"], point["lon"]))
    return best


def build_graph(edge_list, accessible_only=False):
    g = nx.Graph()
    g.add_nodes_from(ag.node_index(IATA))
    for edge in edge_list:
        if accessible_only and not edge.get("accessible", True):
            continue
        g.add_edge(edge["a"], edge["b"])
    return g


def main_sizes(edge_list):
    plain = len(main_component(build_graph(edge_list)))
    step_free = len(main_component(build_graph(edge_list, accessible_only=True)))
    return plain, step_free


def main_component(g):
    return max(nx.connected_components(g), key=len)


def main():
    path = ag.airport_dir(IATA) / "edges.json"
    saved = json.loads(path.read_text(encoding="utf-8"))
    edge_list = saved["edges"]
    nodes = ag.node_index(IATA)
    points = checkpoints()
    sizes = main_sizes(edge_list)

    crossing = []
    for edge in edge_list:
        a, b = nodes[edge["a"]], nodes[edge["b"]]
        if a["zone"] == b["zone"] or edge["type"] in ag.CONTROL_TYPES:
            continue
        kind = control_kind(a, b)
        meters = checkpoint_distance(a, b, points[kind])
        at_checkpoint = meters <= CHECKPOINT_RADIUS_M and not edge.get("inferred")
        crossing.append((edge, kind, meters, at_checkpoint))

    crossing.sort(key=lambda item: (not item[0].get("inferred"), -item[2]))
    kept = list(edge_list)
    for edge, kind, meters, at_checkpoint in crossing:
        label = f"{edge['a']}-{edge['b']} ({edge['type']}, {nodes[edge['a']]['zone']} -> {nodes[edge['b']]['zone']})"
        far = "far" if meters == float("inf") else f"{round(meters)} m"
        status = "at checkpoint"
        if not at_checkpoint:
            trial = [e for e in kept if e is not edge and not e.get("exit_only")]
            if main_sizes(trial) != sizes:
                status = "not at a checkpoint, kept: the only link to part of the graph"
            elif kind == "security" and not edge.get("inferred"):
                status = "away from security: one way, airside to landside only"
                edge["exit_only"] = True
            else:
                kept = [e for e in kept if e is not edge]
                print(f"  removed: {label}, checkpoint {far}")
                continue
        edge["via"] = edge["type"]
        edge["type"] = kind
        print(f"  {kind}: {label}, checkpoint {far}, {status}")

    saved["edges"] = kept
    path.write_text(json.dumps(saved, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{path}: {len(edge_list)} -> {len(kept)} edges")


if __name__ == "__main__":
    main()

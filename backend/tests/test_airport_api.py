"""Контракт «пакету аеропорту» — /api/airport/{iata}/*.

Пакет генерується offline:
    python tools/fetch_osm.py BUD
    python tools/build_airport_graph.py BUD

Тести не ходять у мережу: якщо пакета немає — вони пропускаються (skip),
а не падають, щоб CI без даних залишався зеленим.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app import config
from app.services import airport_graph as ag

IATA = "BUD"
BASE = f"/api/airport/{IATA}"


# --------------------------------------------------------------------------- #
#  фікстури
# --------------------------------------------------------------------------- #
@pytest.fixture(scope="module", autouse=True)
def _require_package() -> None:
    if not ag.package_available(IATA):
        pytest.skip(
            f"немає пакета {IATA}: python tools/fetch_osm.py {IATA} && "
            f"python tools/build_airport_graph.py {IATA}"
        )


@pytest.fixture(scope="module")
def pkg() -> Path:
    return ag.airport_dir(IATA)


@pytest.fixture(scope="module")
def cfg(client) -> dict:
    r = client.get(f"{BASE}/config")
    assert r.status_code == 200
    return r.json()


# --------------------------------------------------------------------------- #
#  артефакти
# --------------------------------------------------------------------------- #
@pytest.mark.parametrize(
    "name",
    [
        "config.json",
        "nodes.json",
        "edges.json",
        "places.json",
        "building.geojson",
        "indoor.geojson",
        "osm_pois.json",
    ],
)
def test_package_files_exist(pkg: Path, name: str) -> None:
    assert (pkg / name).is_file(), f"немає {name} — перегенеруйте пакет"


def test_config_has_georeferenced_floors(cfg: dict) -> None:
    assert cfg["iata"] == IATA
    lon, lat = cfg["center"]
    assert 18 < lon < 20 and 47 < lat < 49, "центр BUD має бути в Будапешті"
    assert cfg["floors"], "у config.json немає жодного поверху"
    assert cfg["license"] == "ODbL 1.0"
    assert "OpenStreetMap" in cfg["attribution"]

    for floor in cfg["floors"]:
        corners = floor["corners"]
        assert len(corners) == 4, "corners мають бути TL, TR, BR, BL"
        for lon_i, lat_i in corners:
            assert 18 < lon_i < 20 and 47 < lat_i < 49
        # TL -> TR має йти на схід, TL -> BL на південь (інакше план дзеркальний)
        tl, tr, _br, bl = corners
        assert tr[0] > tl[0], "верхній-правий кут має бути східніше лівого"
        assert bl[1] < tl[1], "нижній-лівий кут має бути південніше верхнього"


def test_plan_png_served_and_not_blank(client, cfg: dict) -> None:
    from PIL import Image
    import io

    for floor in cfg["floors"]:
        r = client.get(floor["plan_url"])
        assert r.status_code == 200, floor["plan_url"]
        assert r.headers["content-type"] == "image/png"
        im = Image.open(io.BytesIO(r.content)).convert("RGB")
        assert im.width >= 400 and im.height >= 400
        assert max(floor["size_px"]) <= 4096, "MapLibre не любить PNG > 4096 px"
        # план не має бути однотонним
        assert len(set(im.getdata())) > 20


def test_latlon_matches_plan_pixels(cfg: dict, pkg: Path) -> None:
    """lat/lon і x/y описують ту саму точку плану — інакше кути брешуть."""
    places = json.loads((pkg / "places.json").read_text(encoding="utf-8"))["places"]
    floors = {f["floor"]: f for f in cfg["floors"]}

    checked = 0
    for place in places:
        floor = floors.get(place.get("floor"))
        if not floor or place.get("x") is None or place.get("y") is None:
            continue
        tl, tr, _br, bl = floor["corners"]
        w, h = floor["size_px"]
        px = (place["lon"] - tl[0]) / (tr[0] - tl[0]) * w
        py = (place["lat"] - tl[1]) / (bl[1] - tl[1]) * h
        assert abs(px - place["x"]) < 2.0
        assert abs(py - place["y"]) < 2.0
        checked += 1

    assert checked > 100, "замало точок для перевірки геоприв'язки"


# --------------------------------------------------------------------------- #
#  граф
# --------------------------------------------------------------------------- #
def test_nodes_and_edges_are_geographic(client) -> None:
    nodes = client.get(f"{BASE}/nodes").json()
    edges = client.get(f"{BASE}/edges").json()
    assert nodes["count"] > 100
    assert edges["count"] > 100

    ids = set()
    for node in nodes["nodes"]:
        assert node["id"] not in ids, "id вузлів мають бути унікальні"
        ids.add(node["id"])
        assert 18 < node["lon"] < 20 and 47 < node["lat"] < 49
        assert isinstance(node["floor"], int)
        assert node["type"]

    for edge in edges["edges"]:
        assert edge["a"] in ids and edge["b"] in ids, "ребро веде в неіснуючий вузол"
        assert edge["a"] != edge["b"]
        assert edge["type"] in {"walk", "elevator", "escalator", "stairs", "security", "passport"}
        assert edge["meters"] >= 0


def test_graph_is_connected(client) -> None:
    """Після stitch_components у графі майже не має бути ізольованих вузлів."""
    stats = client.get(f"{BASE}/stats").json()
    nodes = client.get(f"{BASE}/nodes").json()["nodes"]
    edges = client.get(f"{BASE}/edges").json()["edges"]
    assert stats["nodes"] == len(nodes)

    parent = {n["id"]: n["id"] for n in nodes}

    def find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for edge in edges:
        ra, rb = find(edge["a"]), find(edge["b"])
        if ra != rb:
            parent[ra] = rb

    largest = max(
        sum(1 for n in nodes if find(n["id"]) == root)
        for root in {find(n["id"]) for n in nodes}
    )
    assert largest / len(nodes) >= 0.95, f"найбільша компонента лише {largest}/{len(nodes)}"


def test_gates_are_on_their_real_floor(client) -> None:
    """A1..A25 — гейти, у кожного є floor і вузол на тому ж поверсі."""
    gates = client.get(f"{BASE}/places?category=gate").json()["places"]
    assert len(gates) >= 40

    floors = {f["floor"] for f in client.get(f"{BASE}/floors").json()}
    for gate in gates:
        assert gate["floor"] in floors
        assert gate.get("node_id"), f"гейт {gate['name']} без вузла"
        node = client.get(f"{BASE}/node/{gate['node_id']}")
        assert node.status_code == 200
        assert node.json()["floor"] == gate["floor"]

    # найважливіший регрес: A12 — на нульовому поверсі
    a12 = client.get(f"{BASE}/node/A12").json()
    assert a12["floor"] == 0


def test_node_accepts_gate_ref_and_place_id(client) -> None:
    assert client.get(f"{BASE}/node/n0009").status_code == 200
    places = client.get(f"{BASE}/places?limit=1").json()["places"]
    assert client.get(f"{BASE}/node/{places[0]['id']}").status_code == 200
    assert client.get(f"{BASE}/node/НЕІСНУЄ").status_code == 404


def test_gate_aliases_resolve(client) -> None:
    """`A12`, `gate_a12` і сирий osm id мають вести в той самий вузол."""
    by_ref = client.get(f"{BASE}/node/A12").json()
    by_legacy = client.get(f"{BASE}/node/gate_a12").json()
    assert by_ref["id"] == by_legacy["id"]

    # старий id кураторського графа теж працює як src маршруту
    route = client.get(f"{BASE}/route", params={"src": "gate_a1", "dst": "gate_a12"}).json()
    assert route["distance_m"] > 0


# --------------------------------------------------------------------------- #
#  маршрути
# --------------------------------------------------------------------------- #
def test_route_between_gates(client) -> None:
    route = client.get(f"{BASE}/route", params={"src": "A12", "dst": "A1"}).json()
    assert route["distance_m"] > 0
    assert route["minutes"] >= 1
    assert len(route["path"]) >= 2
    assert route["steps"][-1] == "You have arrived"
    assert route["from_node"] != route["to_node"]
    for point in route["path"]:
        assert 18 < point["lon"] < 20 and 47 < point["lat"] < 49
        assert "floor" in point


@pytest.mark.parametrize(("origin_id", "destination_id"), [
    ("seating_14406196302", "toilet_6298792770"),
    ("food_7728076184", "atm_7728076183"),
    ("food_7728076184", "shop_5027887027"),
])
def test_coordinate_route_uses_mapped_endpoint_connections(client, origin_id, destination_id) -> None:
    origin = ag.place_index(IATA)[origin_id]
    destination = ag.place_index(IATA)[destination_id]
    response = client.get(f"{BASE}/route", params={
        "src": origin["node_id"], "dst": destination["id"],
        "start_lat": origin["lat"], "start_lon": origin["lon"], "start_floor": origin["floor"],
    })
    assert response.status_code == 200
    route = response.json()
    assert route["unmapped_endpoints"] == []
    for point, expected in ((route["path"][0], origin), (route["path"][-1], destination)):
        assert (point["lat"], point["lon"], point["floor"]) == (expected["lat"], expected["lon"], expected["floor"])
    assert route["destination"]["id"] == destination["id"]
    core = [point["node_id"] for point in route["path"] if not point["node_id"].startswith("@")]
    for start, end in zip(core, core[1:]):
        assert ag._coordinate_graph(IATA).has_edge(start, end)


def test_coordinate_route_marks_estimated_endpoint_links(client) -> None:
    origin = {"lat": 47.43359123696831, "lon": 19.261462384981996, "floor": 1}
    destination = ag.place_index(IATA)["shop_13130548222"]  # CSOKOLADE
    response = client.get(f"{BASE}/route", params={
        "src": "n0130", "dst": destination["id"],
        "start_lat": origin["lat"], "start_lon": origin["lon"], "start_floor": origin["floor"],
    })
    assert response.status_code == 200
    route = response.json()
    assert route["unmapped_endpoints"] == []
    assert route["destination"]["id"] == destination["id"]
    assert route["path"][0]["lat"] == origin["lat"]
    assert route["path"][1]["estimated_from_previous"]
    assert route["path"][-1]["lon"] == destination["lon"]
    assert route["path"][-1]["estimated_from_previous"]


def test_coordinate_graph_penalizes_walkways_that_conflict_with_shop_geometry() -> None:
    original = ag.graph(IATA)["n0131"]["n0132"]
    estimated = ag._coordinate_graph(IATA)["n0131"]["n0132"]
    assert not original["inferred"]
    assert estimated["inferred"]
    assert estimated["weight"] > original["weight"]


def test_route_steps_are_not_repetitive(client) -> None:
    route = client.get(f"{BASE}/route", params={"src": "A12", "dst": "A1"}).json()
    steps = route["steps"]
    assert len(steps) == len(set(steps)), f"повтори у кроках: {steps}"


def test_accessible_route_avoids_stairs(client) -> None:
    plain = client.get(f"{BASE}/route", params={"src": "A12", "dst": "A1"}).json()
    acc = client.get(
        f"{BASE}/route", params={"src": "A12", "dst": "A1", "accessible": "true"}
    ).json()
    assert acc["accessible"] is True
    assert acc["distance_m"] > 0

    edges = client.get(f"{BASE}/edges").json()["edges"]
    stairs = {
        frozenset((e["a"], e["b"]))
        for e in edges
        if e["type"] in {"stairs", "escalator"}
    }
    pairs = zip(plain["path"], plain["path"][1:])
    for a, b in zip(acc["path"], acc["path"][1:]):
        assert frozenset((a["node_id"], b["node_id"])) not in stairs


def test_zone_crossing_edges_are_controls() -> None:
    nodes = ag.node_index(IATA)
    for edge in ag.edges(IATA):
        zones = {nodes[edge["a"]]["zone"], nodes[edge["b"]]["zone"]}
        if len(zones) == 1:
            continue
        expected = "security" if "landside" in zones else "passport"
        assert edge["type"] == expected, f"{edge['a']}-{edge['b']} crosses {zones} as {edge['type']}"


def test_route_from_landside_to_airside_gate_has_security(client) -> None:
    route = client.get(f"{BASE}/route", params={"src": "info_10936755264", "dst": "gate_2199892799"}).json()
    assert "Go through security" in route["steps"]


def test_route_from_schengen_to_non_schengen_gate_has_passport(client) -> None:
    route = client.get(f"{BASE}/route", params={"src": "cafe_7725084344", "dst": "gate_6854292185"}).json()
    assert "Go through passport control" in route["steps"]


def test_route_never_enters_airside_through_a_one_way_exit(client) -> None:
    one_way = {frozenset((e["a"], e["b"])) for e in ag.edges(IATA) if e.get("exit_only")}
    nodes = ag.node_index(IATA)
    route = client.get(f"{BASE}/route", params={"src": "n0181", "dst": "gate_6854292185"}).json()
    ids = [point["node_id"] for point in route["path"]]
    for start, end in zip(ids, ids[1:]):
        if frozenset((start, end)) in one_way:
            assert nodes[end]["zone"] == "landside"
    assert "Go through security" in route["steps"]
    assert "Go through passport control" in route["steps"]


def test_every_place_snaps_to_a_node_in_its_own_zone() -> None:
    g = ag._coordinate_graph(IATA)
    for place in ag.places(IATA):
        if place.get("node_id") not in g:
            continue
        attached = ag._with_endpoints(IATA, g, {"@place": (ag.place_point(place), place["node_id"])})
        link = next(iter(attached["@place"]))
        neighbours = [link]
        if link.endswith(":walkway"):
            neighbours = [n for n in attached[link] if n != "@place"]
        for node in neighbours:
            assert attached.nodes[node]["zone"] == place["zone"], f"{place['id']} snapped to {node}"
            assert attached.nodes[node]["floor"] == place["floor"], f"{place['id']} snapped to {node}"


def test_route_line_ends_at_the_place(client) -> None:
    place = ag.place_index(IATA)["cafe_7725084344"]
    route = client.get(f"{BASE}/route", params={"src": "A1", "dst": place["id"]}).json()
    last = route["path"][-1]
    assert (last["lat"], last["lon"], last["floor"]) == (place["lat"], place["lon"], place["floor"])


def test_route_steps_follow_the_language(client) -> None:
    params = {"src": "n0181", "dst": "gate_2199892799"}
    english = client.get(f"{BASE}/route", params=params).json()["steps"]
    ukrainian = client.get(f"{BASE}/route", params={**params, "lang": "uk"}).json()["steps"]
    hungarian = client.get(f"{BASE}/route", params={**params, "lang": "hu"}).json()["steps"]
    assert "Go through security" in english
    assert "Walk towards Viewing terrace" in english
    assert "Пройдіть контроль безпеки" in ukrainian
    assert ukrainian[-1] == "Ви на місці"
    assert any("Kilátó terasz" in step for step in hungarian)


def test_exit_route_steps_follow_the_language(client) -> None:
    route = client.get(f"{BASE}/exit-route", params={"src": "gate_b4", "lang": "de"}).json()
    assert route["steps"][-1] == "Hier verlassen Sie das Terminal"


def test_route_rejects_unknown_language(client) -> None:
    response = client.get(f"{BASE}/route", params={"src": "A12", "dst": "A1", "lang": "xx"})
    assert response.status_code == 422


def test_step_free_route_from_landside_into_airside(client) -> None:
    response = client.get(f"{BASE}/route", params={"src": "n0183", "dst": "A1", "accessible": "true"})
    assert response.status_code == 200
    assert "Go through security" in response.json()["steps"]


def test_route_handles_unknown_point(client) -> None:
    r = client.get(f"{BASE}/route", params={"src": "НЕІСНУЄ", "dst": "A1"})
    assert r.status_code == 404
    assert "НЕІСНУЄ" in r.json()["detail"]


def test_nearest_node(client, cfg: dict) -> None:
    lon, lat = cfg["center"]
    near = client.get(f"{BASE}/nearest", params={"lat": lat, "lon": lon}).json()
    assert near["distance_m"] < 1500
    assert "node_id" in near

    # з фільтром по поверху — вузол саме цього поверху
    floored = client.get(
        f"{BASE}/nearest", params={"lat": lat, "lon": lon, "floor": 1}
    ).json()
    assert floored["floor"] == 1


# --------------------------------------------------------------------------- #
#  геометрія для 3D
# --------------------------------------------------------------------------- #
def test_building_geojson_has_height(client) -> None:
    r = client.get(f"{BASE}/building")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/geo+json")
    data = r.json()
    assert data["type"] == "FeatureCollection"
    assert data["features"], "немає жодної будівлі"

    for feature in data["features"]:
        geom = feature["geometry"]
        assert geom["type"] in {"Polygon", "MultiPolygon"}
        props = feature["properties"]
        assert props["height"] > 0, "fill-extrusion без height невидимий"


def test_indoor_geojson_is_filterable_by_floor(client, cfg: dict) -> None:
    """Фронт фільтрує одним ['==', ['get','floor'], n] — отже floor має бути числом."""
    data = client.get(f"{BASE}/indoor").json()
    assert data["features"]
    known = {f["floor"] for f in cfg["floors"]}
    floors = set()
    for feature in data["features"]:
        props = feature["properties"]
        assert isinstance(props["floor"], int), "floor має бути цілим числом"
        assert feature["geometry"]["type"] == "Polygon"
        floors.add(props["floor"])
    assert floors <= known, f"є приміщення на невідомих поверхах: {floors - known}"
    assert len(floors) >= 2, "indoor має покривати кілька поверхів"


# --------------------------------------------------------------------------- #
#  сторінка карти
# --------------------------------------------------------------------------- #
def test_web_map_page_is_served(client) -> None:
    r = client.get("/map/")
    assert r.status_code == 200
    assert "text/html" in r.headers["content-type"]
    assert "maplibre-gl.js" in r.text
    # сторінка (рендерер Front 2) читає ./airports/{IATA}/… — це віддає бекенд (routers/map_assets.py):
    # вбудовані дані для BUD, пакет data/airports/{IATA} для інших аеропортів
    assert "./airports/" in r.text
    assert client.get("/map/airports/BUD/config.json").status_code == 200

    for url in ("/static/vendor/maplibre-gl.js", "/static/vendor/maplibre-gl.css"):
        assert client.get(url).status_code == 200, url


def test_editor_is_gone(client) -> None:
    """Редактор розмітки прибрано з проєкту — ні роутів, ні статики."""
    assert client.get("/editor/").status_code == 404
    assert client.get(f"{BASE}/editor-data").status_code == 404
    assert client.post(f"{BASE}/save", json={}).status_code == 404


# --------------------------------------------------------------------------- #
#  помилки
# --------------------------------------------------------------------------- #
def test_unknown_airport_is_404(client) -> None:
    r = client.get("/api/airport/ZZZ/config")
    assert r.status_code == 404
    assert "fetch_osm.py" in r.json()["detail"], "підказка має казати, як згенерувати пакет"


def test_unknown_scoped_paths_are_404(client) -> None:
    assert client.get("/api/airport/ZZZ/stats").status_code == 404
    assert client.get("/api/airport/ZZZ/nodes").status_code == 404
    assert client.get("/api/airport/ZZZ/route?src=a&dst=b").status_code == 404

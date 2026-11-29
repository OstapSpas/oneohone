"""Контракт схематичної карти: /api/map + узгодженість з графом і POI."""
from __future__ import annotations

import json
import xml.etree.ElementTree as ET

from fastapi.testclient import TestClient

from app.config import DATA_DIR

MAP_DIR = DATA_DIR / "map"


def _data(name: str) -> dict:
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


def _bbox(polygon: list[list[float]]) -> tuple[float, float, float, float]:
    """(x0, y0, x1, y1) для списку точок полігону."""
    xs = [p[0] for p in polygon]
    ys = [p[1] for p in polygon]
    return min(xs), min(ys), max(xs), max(ys)


def test_map_artifacts_exist() -> None:
    """build_map.py має бути запущений — інакше демо покаже порожню карту."""
    assert (MAP_DIR / "bud.json").exists(), "немає data/map/bud.json — запусти tools/build_map.py"
    for floor in (0, 1, 2):
        assert (MAP_DIR / f"bud_{floor}.svg").exists(), f"немає bud_{floor}.svg"


def test_map_manifest_endpoint(client: TestClient) -> None:
    response = client.get("/api/map/BUD")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    assert "max-age" in response.headers.get("cache-control", "")

    body = response.json()
    assert body["airport"] == "BUD"
    assert body["version"] >= 1
    assert body["attribution"]
    assert body["projection"]["plan_width"] == 1600
    assert body["projection"]["plan_height"] == 1100
    assert body["floors"]
    assert body["features"]
    assert body["places"]
    assert body["nodes"]


def test_map_unknown_airport_is_404(client: TestClient) -> None:
    assert client.get("/api/map/XXX").status_code == 404


def test_floor_svg_endpoint(client: TestClient) -> None:
    for floor in (0, 1, 2):
        response = client.get(f"/api/map/BUD/{floor}.svg")
        assert response.status_code == 200, f"поверх {floor}"
        assert response.headers["content-type"].startswith("image/svg+xml")
        # SVG мусить бути валідним XML, інакше <Image> на фронті покаже пустоту
        ET.fromstring(response.text)


def test_missing_floor_is_404(client: TestClient) -> None:
    assert client.get("/api/map/BUD/9.svg").status_code == 404


def test_floors_endpoint(client: TestClient) -> None:
    response = client.get("/api/map/BUD/floors")
    assert response.status_code == 200
    levels = [f["level"] for f in response.json()]
    assert levels == [0, 1, 2]


def test_projection_matches_graph_meta() -> None:
    """Клієнт малює точки у просторі nodes.json — проєкція мусить збігатися."""
    manifest = json.loads((MAP_DIR / "bud.json").read_text(encoding="utf-8"))
    meta = _data("nodes.json")["meta"]
    assert manifest["projection"]["plan_width"] == meta["plan_width"]
    assert manifest["projection"]["plan_height"] == meta["plan_height"]
    assert manifest["projection"]["meters_per_pixel"] == meta["meters_per_pixel"]


def test_every_place_is_on_the_map() -> None:
    """Кожен POI з places.json має бути у маніфесті — інакше точка зникне з карти."""
    manifest = json.loads((MAP_DIR / "bud.json").read_text(encoding="utf-8"))
    manifest_ids = {p["id"] for p in manifest["places"]}
    for place in _data("places.json")["places"]:
        assert place["id"] in manifest_ids, f"POI {place['id']} відсутній у карті"


def test_every_node_is_on_the_map() -> None:
    manifest = json.loads((MAP_DIR / "bud.json").read_text(encoding="utf-8"))
    manifest_ids = {n["id"] for n in manifest["nodes"]}
    for node in _data("nodes.json")["nodes"]:
        assert node["id"] in manifest_ids, f"вузол {node['id']} відсутній у карті"


def test_all_coordinates_inside_plan() -> None:
    """Жодна точка не має вилітати за полотно — інакше вона поза екраном."""
    manifest = json.loads((MAP_DIR / "bud.json").read_text(encoding="utf-8"))
    width = manifest["projection"]["plan_width"]
    height = manifest["projection"]["plan_height"]
    for item in [*manifest["places"], *manifest["nodes"]]:
        assert 0 <= item["x"] <= width, f"{item['id']} x={item['x']} поза планом"
        assert 0 <= item["y"] <= height, f"{item['id']} y={item['y']} поза планом"


def test_zone_areas_do_not_overlap() -> None:
    """Зони одного поверху не мають накладатися — інакше кольори змішаються."""
    manifest = json.loads((MAP_DIR / "bud.json").read_text(encoding="utf-8"))
    by_level: dict[int, list[dict]] = {}
    for feature in manifest["features"]:
        if feature["kind"] == "zone_area":
            by_level.setdefault(feature["level"], []).append(feature)

    for level, zones in by_level.items():
        for i, a in enumerate(zones):
            ax0, ay0, ax1, ay1 = _bbox(a["polygon"])
            for b in zones[i + 1:]:
                bx0, by0, bx1, by1 = _bbox(b["polygon"])
                overlaps = not (ax1 <= bx0 or bx1 <= ax0 or ay1 <= by0 or by1 <= ay0)
                assert not overlaps, f"поверх {level}: зони {a['zone']} і {b['zone']} перетинаються"


def test_every_place_inside_its_zone() -> None:
    """POI мусить лежати у своїй зоні, інакше колір підкладки бреше."""
    manifest = json.loads((MAP_DIR / "bud.json").read_text(encoding="utf-8"))
    zones = {
        (f["level"], f["zone"]): _bbox(f["polygon"])
        for f in manifest["features"]
        if f["kind"] == "zone_area"
    }
    for place in manifest["places"]:
        key = (place.get("floor"), place.get("zone"))
        assert key in zones, f"POI {place['id']}: немає зони {key}"
        x0, y0, x1, y1 = zones[key]
        assert x0 <= place["x"] <= x1 and y0 <= place["y"] <= y1, (
            f"POI {place['id']} ({place['x']},{place['y']}) поза зоною {key}"
        )


def test_corridors_connect_known_nodes() -> None:
    """Коридор малюється з графа — обидві точки мусять існувати."""
    manifest = json.loads((MAP_DIR / "bud.json").read_text(encoding="utf-8"))
    node_positions = {(n["id"], n["floor"]): (n["x"], n["y"]) for n in manifest["nodes"]}
    node_ids = {n["id"] for n in manifest["nodes"]}
    for feature in manifest["features"]:
        if feature["kind"] not in {"corridor", "control"}:
            continue
        start, end = feature["polyline"]
        level = feature["level"]
        matched = [nid for nid in node_ids if node_positions.get((nid, level)) in (tuple(start), tuple(end))]
        assert len(matched) == 2, f"ребро {feature['id']} не прив'язане до двох вузлів поверху {level}"


# --- реальна карта (тайловий провайдер) ------------------------------------


def _basemap_meta() -> dict:
    return json.loads((MAP_DIR / "basemap.json").read_text(encoding="utf-8"))


def test_basemap_artifacts_exist() -> None:
    """Реальна карта має бути завантажена — інакше демо покаже лише схему."""
    assert (MAP_DIR / "basemap.json").exists(), (
        "немає data/map/basemap.json — запусти tools/build_basemap.py --fit"
    )
    meta = _basemap_meta()
    assert (MAP_DIR / meta["image"]).exists(), f"немає {meta['image']}"


def test_basemap_has_attribution() -> None:
    """Будь-який тайловий провайдер вимагає видимої атрибуції."""
    meta = _basemap_meta()
    assert meta["attribution"].strip(), "порожня атрибуція провайдера"
    assert meta["provider"]
    assert meta["license_note"]


def test_basemap_endpoints(client: TestClient) -> None:
    image = client.get("/api/map/BUD/basemap.jpg")
    assert image.status_code == 200
    assert image.headers["content-type"].startswith("image/jpeg")
    assert len(image.content) > 10_000, "карта підозріло мала — можливо, порожня"
    # JPEG-магія
    assert image.content[:2] == b"\xff\xd8"

    meta = client.get("/api/map/BUD/basemap.json")
    assert meta.status_code == 200
    assert meta.json()["bbox"]["north"] > meta.json()["bbox"]["south"]


def test_basemap_bbox_matches_mercator() -> None:
    """bbox мусить бути справжнім: збігатися з перерахунком тайлів."""
    meta = _basemap_meta()
    zoom = meta["zoom"]
    x_min, x_max = meta["tile_range"]["x"]
    y_min, y_max = meta["tile_range"]["y"]
    width = meta["width_px"]
    height = meta["height_px"]

    assert width == (x_max - x_min + 1) * meta["tile_size"]
    assert height == (y_max - y_min + 1) * meta["tile_size"]

    # масштаб має відповідати формулі Web Mercator
    expected_mpp = 156543.03392 * abs(__import__("math").cos(
        __import__("math").radians(meta["center"]["lat"])
    )) / 2 ** zoom
    assert abs(meta["meters_per_pixel"] - expected_mpp) < 0.01, (
        f"масштаб {meta['meters_per_pixel']} не збігається з {expected_mpp:.4f}"
    )


def test_all_geocoded_pois_fall_inside_basemap() -> None:
    """POI з реальними координатами мусять лягти на знімок, а не за його межі."""
    meta = _basemap_meta()
    bbox = meta["bbox"]
    width, height = meta["width_px"], meta["height_px"]

    geocoded = [p for p in _data("places.json")["places"] if p.get("lat") and p.get("lon")]
    assert geocoded, "немає жодного POI з lat/lon — нема що перевіряти"

    for place in geocoded:
        x = (place["lon"] - bbox["west"]) / (bbox["east"] - bbox["west"]) * width
        y = (bbox["north"] - place["lat"]) / (bbox["north"] - bbox["south"]) * height
        assert 0 <= x <= width, f"{place['id']} x={x:.0f} поза знімком"
        assert 0 <= y <= height, f"{place['id']} y={y:.0f} поза знімком"


def test_basemap_is_not_a_blank_image() -> None:
    """Захист від провайдера, що віддає порожній тайл (так робив CARTO)."""
    from PIL import Image
    import numpy as np

    meta = _basemap_meta()
    image = Image.open(MAP_DIR / meta["image"]).convert("RGB")
    array = np.array(image)
    unique = len(np.unique(array.reshape(-1, 3), axis=0))
    assert unique > 1000, f"лише {unique} кольорів — карта фактично порожня"
    assert array.std() > 10, "зображення однорідне — це не карта"


def test_manifest_exposes_basemap() -> None:
    """Фронт має отримати URL карти і геоприв'язку одним запитом."""
    manifest = json.loads((MAP_DIR / "bud.json").read_text(encoding="utf-8"))
    basemap = manifest.get("basemap")
    assert basemap, "у маніфесті немає блоку basemap"
    assert basemap["url"].startswith("/api/map/")
    assert basemap["attribution"]
    assert basemap["bbox"]
    assert basemap["width_px"] > 0 and basemap["height_px"] > 0
    assert "geo_to_px" in basemap

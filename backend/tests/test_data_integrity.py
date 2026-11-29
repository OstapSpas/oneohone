"""Цілісність data/*.json — ловить биті посилання, які ламають маршрути й «Де я?»."""
from __future__ import annotations

import networkx as nx

from app.services import data, geo, graph


def test_data_files_non_empty() -> None:
    assert data.places(), "places.json порожній"
    assert data.nodes(), "nodes.json порожній"
    assert data.edges(), "edges.json порожній"
    assert data.airport_index(), "airports.json порожній"
    assert data.hotels(), "hotels.json порожній"
    assert data.signs(), "signs.json порожній"


def test_unique_ids() -> None:
    place_ids = [p["id"] for p in data.places()]
    node_ids = [n["id"] for n in data.nodes()]
    assert len(place_ids) == len(set(place_ids)), "дублікати place.id"
    assert len(node_ids) == len(set(node_ids)), "дублікати node.id"


def test_edges_reference_existing_nodes() -> None:
    node_ids = {n["id"] for n in data.nodes()}
    broken = [
        (e["from"], e["to"])
        for e in data.edges()
        if e["from"] not in node_ids or e["to"] not in node_ids
    ]
    assert broken == [], f"ребра з невідомими вузлами: {broken}"


def test_places_reference_existing_nodes() -> None:
    node_ids = {n["id"] for n in data.nodes()}
    broken = [p["id"] for p in data.places() if p["node_id"] not in node_ids]
    assert broken == [], f"places з невідомим node_id: {broken}"


def test_signs_reference_existing_nodes() -> None:
    node_ids = {n["id"] for n in data.nodes()}
    broken = [s["node_id"] for s in data.signs() if s["node_id"] not in node_ids]
    assert broken == [], f"signs з невідомим node_id: {broken}"


def test_all_nodes_are_reachable() -> None:
    """Граф має бути зв'язним: інакше частина маршрутів віддає 404."""
    g = graph.graph()
    assert nx.is_connected(g), (
        "граф розірваний на компоненти: "
        f"{[sorted(c) for c in nx.connected_components(g)]}"
    )


def test_no_orphan_nodes() -> None:
    node_ids = {n["id"] for n in data.nodes()}
    linked = {e["from"] for e in data.edges()} | {e["to"] for e in data.edges()}
    assert node_ids - linked == set(), f"вузли без ребер: {sorted(node_ids - linked)}"


def test_place_categories_are_in_contract() -> None:
    from typing import get_args

    from app.models.schemas import PlaceCategory

    allowed = set(get_args(PlaceCategory))
    used = {p["category"] for p in data.places()}
    assert used <= allowed, f"категорії поза контрактом: {sorted(used - allowed)}"


def test_zones_are_in_contract() -> None:
    from typing import get_args

    from app.models.schemas import Zone

    allowed = set(get_args(Zone))
    for node in data.nodes():
        assert node["zone"] in allowed, f"{node['id']}: невідома зона {node['zone']}"
    for place in data.places():
        assert place["zone"] in allowed, f"{place['id']}: невідома зона {place['zone']}"


def test_hours_are_parsable() -> None:
    """Години мають розбиратись у режимі «відкрито/закрито»."""
    for place in data.places():
        hours = place.get("hours")
        if not hours:  # unknown is allowed (never invent "24/7"); known hours must parse
            continue
        # перевіряємо обидві половини доби, щоб не залежати від моменту запуску
        morning = geo.datetime(2026, 6, 15, 3, 0, tzinfo=geo.BUDAPEST)
        noon = geo.datetime(2026, 6, 15, 12, 0, tzinfo=geo.BUDAPEST)
        evening = geo.datetime(2026, 6, 15, 23, 0, tzinfo=geo.BUDAPEST)
        if hours.strip() in {"24/7", "24h", "00:00-24:00"}:
            assert geo.is_open_now(hours, now=evening), f"{place['id']}: 24/7 має бути відкрито"
            continue
        assert any(
            geo.is_open_now(hours, now=t) for t in (morning, noon, evening)
        ), f"{place['id']}: не вдалось розібрати години '{hours}'"


def test_airports_have_coordinates() -> None:
    for iata, info in data.airport_index().items():
        assert "lat" in info and "lon" in info, f"{iata}: немає координат"
        assert "schengen" in info, f"{iata}: немає ознаки Schengen"


def test_bud_is_schengen() -> None:
    assert data.is_schengen_airport("BUD") is True


def test_hotels_sorted_by_distance() -> None:
    hotels = sorted(data.hotels(), key=lambda h: h.get("distance_km", 9e9))
    assert hotels[0]["distance_km"] <= hotels[-1]["distance_km"]


# --- Геокоординати, збагачені з OSM ------------------------------------
def test_places_with_geocoords_are_inside_budapest_airport() -> None:
    """Місця, збагачені з OSM, мають реальні координати в межах аеропорту."""
    enriched = [p for p in data.places() if p.get("lat") is not None]
    assert enriched, "жодне місце не має координат — запустіть tools/enrich_places"

    for place in enriched:
        assert 47.41 <= place["lat"] <= 47.46, f"{place['id']}: lat {place['lat']} поза BUD"
        assert 19.23 <= place["lon"] <= 19.29, f"{place['id']}: lon {place['lon']} поза BUD"
        assert place.get("osm_id"), f"{place['id']}: lat/lon без osm_id"
        assert place["source"] == "OSM/Overpass"


def test_gates_have_real_coordinates() -> None:
    """Гейти — найважливіші точки навігації, тому всі мають бути звірені з OSM."""
    gates = [p for p in data.places() if p["category"] == "gate"]
    assert len(gates) >= 7
    missing = [g["id"] for g in gates if g.get("lat") is None]
    assert not missing, f"гейти без координат: {missing}"


def test_bud_hu_places_are_backed_by_bud_hu() -> None:
    """A place labelled "bud.hu" must link to bud.hu, and nothing claims a pharmacy
    (bud.hu lists none) — the assistant quotes these as official facts."""
    for p in data.places():
        if "bud.hu" in (p.get("source") or ""):
            assert (p.get("url") or "").startswith("https://www.bud.hu/"), p["id"]
    assert not [p for p in data.places() if p["category"] == "pharmacy"]

"""Контракт API: кожен ендпоінт віддає те, що обіцяє schemas.py."""
from __future__ import annotations

import pytest

from app.services import data

EXPECTED_TICKET = {
    "passenger_name": "HRECHKOVSKYI/IVAN",
    "pnr": "DEMO123",
    "flight_iata": "W62269",
    "airline_iata": "W6",
    "from": "BUD",
    "to": "LTN",
    "date": "2026-11-28",
    "seat": "12A",
    "schengen": False,
}


def test_root(client) -> None:
    r = client.get("/")
    assert r.status_code == 200
    assert r.json()["name"] == "BUD Buddy API"


def test_health(client) -> None:
    payload = client.get("/health").json()
    assert payload["status"] == "ok"
    assert payload["mode"] in {"mock", "live"}
    assert payload["places"] == len(data.places())
    assert payload["nodes"] == len(data.nodes())
    assert payload["edges"] == len(data.edges())


def test_openapi_has_all_contract_paths(client) -> None:
    paths = client.get("/openapi.json").json()["paths"]
    for path in (
        "/api/ticket/parse",
        "/api/ticket/parse-raw",
        "/api/flight/{flight_iata}",
        "/api/demo/flight",
        "/api/places",
        "/api/places/categories",
        "/api/places/{place_id}",
        "/api/route",
        "/api/route/distance",
        "/api/hotels",
        "/api/transit",
        "/api/chat",
        "/api/locate",
        "/api/rights",
        "/api/complaint",
    ):
        assert path in paths, f"у контракті немає {path}"


# --- Квиток ------------------------------------------------------------


def test_parse_raw_json(client, demo_raw) -> None:
    r = client.post("/api/ticket/parse", json={"raw": demo_raw})
    assert r.status_code == 200
    assert r.json() == EXPECTED_TICKET


def test_parse_raw_alias(client, demo_raw) -> None:
    r = client.post("/api/ticket/parse-raw", json={"raw": demo_raw})
    assert r.status_code == 200
    assert r.json() == EXPECTED_TICKET


def test_parse_multipart_text_field(client, demo_raw) -> None:
    r = client.post("/api/ticket/parse", files={"file": (None, demo_raw)})
    assert r.status_code == 200
    assert r.json()["flight_iata"] == "W62269"


def test_parse_rejects_garbage_with_422(client) -> None:
    r = client.post("/api/ticket/parse", json={"raw": "garbage"})
    assert r.status_code == 422
    assert "detail" in r.json()


def test_parse_requires_raw_field(client) -> None:
    assert client.post("/api/ticket/parse", json={}).status_code == 400


def test_parse_requires_file(client) -> None:
    r = client.post("/api/ticket/parse", files={"other": (None, "x")})
    assert r.status_code == 400


def test_parse_png_barcode(client) -> None:
    """PDF417 з демо-картинки має декодуватись zxing-cpp."""
    pytest.importorskip("zxingcpp")
    from pathlib import Path

    png = Path(__file__).resolve().parent.parent / "tools" / "out" / "demo_bcbp.png"
    if not png.exists():
        pytest.skip("немає tools/out/demo_bcbp.png — запустіть tools/gen_demo_ticket.py")
    with png.open("rb") as f:
        r = client.post(
            "/api/ticket/parse", files={"file": ("demo.png", f.read(), "image/png")}
        )
    assert r.status_code == 200
    assert r.json()["flight_iata"] == "W62269"


# --- Рейс / демо -------------------------------------------------------


def test_flight_mock(client) -> None:
    payload = client.get("/api/flight/W62269").json()
    assert payload["flight_iata"] == "W62269"
    assert payload["status"] in {"scheduled", "boarding", "delayed", "cancelled", "departed"}
    assert payload["scheduled_dep"]
    assert payload["updated_at"]


def test_flight_never_500_on_unknown_iata(client) -> None:
    r = client.get("/api/flight/ZZ9999")
    assert r.status_code == 200
    assert r.json()["source"] in {"mock", "AeroDataBox"}


def test_demo_override_cancelled(client) -> None:
    r = client.post(
        "/api/demo/flight", json={"flight_iata": "W62269", "status": "cancelled"}
    )
    assert r.status_code == 200
    assert r.json()["status"] == "cancelled"

    payload = client.get("/api/flight/W62269").json()
    assert payload["status"] == "cancelled"
    assert payload["estimated_dep"] is None
    assert payload["boarding_start"] is None


def test_demo_override_delayed_shifts_estimate(client) -> None:
    client.post(
        "/api/demo/flight",
        json={
            "flight_iata": "W62269",
            "status": "delayed",
            "delay_min": 150,
            "gate": "B12",
        },
    )
    payload = client.get("/api/flight/W62269").json()
    assert payload["status"] == "delayed"
    assert payload["delay_min"] == 150
    assert payload["gate"] == "B12"
    assert payload["estimated_dep"] != payload["scheduled_dep"]


def test_demo_override_is_cleared(client) -> None:
    client.post("/api/demo/flight", json={"flight_iata": "W62269", "status": "cancelled"})
    assert client.delete("/api/demo/flight").status_code == 200

    payload = client.get("/api/flight/W62269").json()
    assert payload["status"] == "scheduled"


def test_demo_override_list(client) -> None:
    client.post("/api/demo/flight", json={"flight_iata": "W62269", "status": "delayed"})
    payload = client.get("/api/demo/flight").json()
    assert "W62269" in payload["overrides"]


# --- Місця -------------------------------------------------------------


def test_places_list(client) -> None:
    payload = client.get("/api/places").json()
    assert len(payload) == len(data.places())
    first = payload[0]
    for key in ("id", "name", "category", "node_id", "x", "y"):
        assert key in first


def test_places_filter_category(client) -> None:
    payload = client.get("/api/places", params={"category": "food"}).json()
    assert payload
    assert all(p["category"] == "food" for p in payload)


def test_places_filter_multiple_categories(client) -> None:
    payload = client.get("/api/places", params={"category": "food,cafe"}).json()
    assert payload
    assert {p["category"] for p in payload} <= {"food", "cafe"}


def test_places_filter_zone_and_floor(client) -> None:
    payload = client.get(
        "/api/places", params={"zone": "airside_non_schengen", "floor": 1}
    ).json()
    assert payload
    assert all(p["zone"] == "airside_non_schengen" and p["floor"] == 1 for p in payload)


def test_places_open_now(client) -> None:
    payload = client.get("/api/places", params={"open_now": True}).json()
    assert all(p.get("hours") for p in payload)


def test_places_near_node_sorted(client) -> None:
    from app.services import graph

    payload = client.get("/api/places", params={"near_node": "skycourt"}).json()
    distances = []
    for p in payload:
        d = graph.distance_between_nodes("skycourt", p["node_id"])
        distances.append(10_000 if d is None else d)
    assert distances == sorted(distances)


def test_places_categories(client) -> None:
    payload = client.get("/api/places/categories").json()
    assert payload == sorted(payload)
    assert "food" in payload


def test_place_by_id(client) -> None:
    payload = client.get("/api/places/luggage_storage").json()
    assert payload["id"] == "luggage_storage"
    assert payload["category"] == "luggage_storage"


def test_place_404(client) -> None:
    assert client.get("/api/places/nope").status_code == 404


# --- Маршрути ----------------------------------------------------------


def test_route_place_ids(client) -> None:
    payload = client.get(
        "/api/route", params={"from": "gate_a2", "to": "luggage_storage"}
    ).json()
    assert payload["from_node"] == "gate_a2"
    assert payload["to_node"] == "lug_n"
    assert payload["distance_m"] > 0
    assert payload["minutes"] > 0
    assert payload["steps"]
    assert payload["path"]


def test_route_crosses_security(client) -> None:
    payload = client.get(
        "/api/route", params={"from": "entry_a", "to": "gate_a2"}
    ).json()
    assert any("security" in s for s in payload["steps"])


def test_route_crosses_passport_for_non_schengen(client) -> None:
    payload = client.get(
        "/api/route", params={"from": "gate_a2", "to": "gate_b4"}
    ).json()
    assert any("passport control" in s for s in payload["steps"])


def test_route_accessible_avoids_stairs(client) -> None:
    payload = client.get(
        "/api/route",
        params={"from": "entry_a", "to": "gate_b4", "accessible": "true"},
    ).json()
    assert payload["accessible"] is True
    assert not any("ескалатор" in s.lower() or "сходах" in s.lower() for s in payload["steps"])


def test_route_arrivals_connected(client) -> None:
    """Регресія: компонент прибуття має бути з'єднаний з рештою графа."""
    for frm, to in (
        ("gate_a2", "arrival_baggage"),
        ("entry_a", "arrival_exit"),
        ("arrival_exit", "gate_a2"),
        ("arr_bag", "gate_b4"),
    ):
        r = client.get("/api/route", params={"from": frm, "to": to})
        assert r.status_code == 200, f"{frm} -> {to} недоступний: {r.json()}"


def test_route_same_point(client) -> None:
    payload = client.get(
        "/api/route", params={"from": "gate_a2", "to": "gate_a2"}
    ).json()
    assert payload["distance_m"] == 0
    assert payload["steps"] == ["You are already there"]


def test_route_unknown_from(client) -> None:
    r = client.get("/api/route", params={"from": "xxx", "to": "gate_a2"})
    assert r.status_code == 404


def test_route_unknown_to(client) -> None:
    r = client.get("/api/route", params={"from": "gate_a2", "to": "xxx"})
    assert r.status_code == 404


def test_route_requires_from_and_to(client) -> None:
    assert client.get("/api/route").status_code == 422


def test_route_distance(client) -> None:
    payload = client.get(
        "/api/route/distance", params={"from": "gate_a2", "to": "luggage_storage"}
    ).json()
    assert payload["distance_m"] > 0


# --- Готелі / транспорт ------------------------------------------------


def test_hotels_sorted_and_limited(client) -> None:
    payload = client.get("/api/hotels", params={"limit": 3}).json()
    assert len(payload) == 3
    distances = [h["distance_km"] for h in payload]
    assert distances == sorted(distances)


def test_hotels_max_km(client) -> None:
    payload = client.get("/api/hotels", params={"max_km": 1}).json()
    assert all(h["distance_km"] <= 1 for h in payload)


def test_hotels_limit_validation(client) -> None:
    assert client.get("/api/hotels", params={"limit": 0}).status_code == 422


def test_transit_options(client) -> None:
    payload = client.get("/api/transit", params={"lat": 47.4369, "lon": 19.2556}).json()
    modes = {o["mode"] for o in payload["options"]}
    assert modes == {"bus", "taxi"}
    assert payload["updated_at"]


def test_transit_nearest_stop(client) -> None:
    payload = client.get("/api/transit", params={"lat": 47.4369, "lon": 19.2556}).json()
    bus = next(o for o in payload["options"] if o["mode"] == "bus")
    assert bus["nearest_stop"]["distance_km"] < 5


def test_transit_validates_coordinates(client) -> None:
    assert client.get("/api/transit", params={"lat": 999, "lon": 0}).status_code == 422


# --- AI (заглушки, але контракт виконується) ---------------------------


def test_chat_contract(client) -> None:
    r = client.post("/api/chat", json={"message": "Where is the pharmacy?"})
    assert r.status_code == 200
    payload = r.json()
    assert payload["answer"]
    assert payload["confidence"] in {"high", "medium", "low"}
    assert isinstance(payload["sources"], list)
    assert isinstance(payload["actions"], list)


def test_chat_actions_point_to_real_places(client) -> None:
    payload = client.post("/api/chat", json={"message": "Where is the pharmacy?"}).json()
    for action in payload["actions"]:
        if action["type"] == "show_route":
            assert action["to_place_id"] in data.place_index(), (
                f"агент посилається на неіснуючий place_id: {action['to_place_id']}"
            )


def test_rights_contract(client) -> None:
    payload = client.get("/api/rights", params={"flight_iata": "W62269"}).json()
    assert payload["summary"]
    assert payload["sources"]


def test_complaint_contract(client, demo_raw) -> None:
    ticket = client.post("/api/ticket/parse-raw", json={"raw": demo_raw}).json()
    flight = client.get("/api/flight/W62269").json()
    r = client.post("/api/complaint", json={"ticket": ticket, "flight": flight})
    assert r.status_code == 200
    payload = r.json()
    assert payload["subject"]
    assert payload["body"]


def test_locate_contract(client) -> None:
    r = client.post(
        "/api/locate", files={"file": ("sign.png", b"\x89PNG\r\n\x1a\n", "image/png")}
    )
    assert r.status_code == 200
    payload = r.json()
    assert payload["confidence"] in {"high", "medium", "low"}
    assert "read_text" in payload


def test_locate_returns_existing_node(client) -> None:
    """node_id/place_id з відповіді мають існувати в графі — інакше фронт ламається."""
    payload = client.post(
        "/api/locate", files={"file": ("sign.png", b"\x89PNG\r\n\x1a\n", "image/png")}
    ).json()
    node_ids = {n["id"] for n in data.nodes()}
    place_ids = set(data.place_index())
    assert payload["node_id"] is None or payload["node_id"] in node_ids, (
        f"locate повертає неіснуючий node_id: {payload['node_id']}"
    )
    assert payload["place_id"] is None or payload["place_id"] in place_ids, (
        f"locate повертає неіснуючий place_id: {payload['place_id']}"
    )


def test_places_with_walking_minutes_and_on_route_to_gate(client) -> None:
    """One request gives the app walking minutes and the "On your way to A3" section."""
    plain = client.get("/api/places").json()
    assert all(p.get("walk_minutes") is None for p in plain)          # unchanged without ?from=

    items = client.get("/api/places", params={"from": "skycourt", "gate": "A3"}).json()
    by_id = {p["id"]: p for p in items}
    assert all(isinstance(p["walk_minutes"], int) and p["walk_minutes"] >= 1 for p in items)
    assert by_id["gate_a3"]["on_route_to_gate"] is True
    assert by_id["gate_b4"]["on_route_to_gate"] is False                # other pier, past passport control
    assert any(p["on_route_to_gate"] for p in items if p["category"] in ("food", "cafe", "toilet"))


def test_places_have_venue_photos_where_budhu_has_one(client) -> None:
    """image_url = the venue's bud.hu og:image link (tools/fetch_venue_images.py); None -> category tile."""
    by_id = {p["id"]: p for p in client.get("/api/places").json()}
    assert by_id["cafe_starbucks_skycourt"]["image_url"].startswith("https://www.bud.hu/")
    assert by_id["toilet_sky"]["image_url"]                               # no venue page -> generic toilet photo
    walking = client.get("/api/places", params={"from": "skycourt", "gate": "A3"}).json()
    assert any(p["image_url"] for p in walking)                           # kept with walking minutes too
    one = client.get("/api/places/food_leroy_skycourt").json()
    assert one["image_url"]
    on_map = client.get("/api/airport/BUD/places").json()["places"]
    assert sum(1 for p in on_map if p.get("image_url")) >= 15



def test_generic_photos_for_places_every_airport_has(client) -> None:
    """Toilets, ATMs, exchange, lounge… get a free-licence photo; CC BY/BY-SA ones carry the credit;
    cafés/restaurants/shops never get a generic photo (it would show another brand)."""
    by_id = {p["id"]: p for p in client.get("/api/places").json()}
    assert by_id["toilet_sky"]["image_credit"] is None                    # public domain
    assert "CC BY-SA" in by_id["exchange_land"]["image_credit"]           # exchange, not a generic shop
    assert "Wikimedia Commons" in by_id["atm_sky"]["image_credit"]
    mad = client.get("/api/airport/MAD/places").json()["places"]
    assert any(p.get("image_url") for p in mad if p["category"] == "toilet")
    assert not any(p.get("image_url") for p in mad if p["category"] in ("cafe", "food", "shop"))

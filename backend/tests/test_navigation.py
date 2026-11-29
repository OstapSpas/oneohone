"""Navigation without GPS indoors: airport detection, photo -> position on the OSM map,
photo + destination -> route, nearest exit after landing, AI chat aware of the current airport."""
from __future__ import annotations

import io

import pytest

from app.ai import map_locate, vision
from app.ai.prompts import build_system_prompt, has_landed, passenger_airport

PHOTO = ("sign.jpg", io.BytesIO(b"\xff\xd8\xff fake jpeg"), "image/jpeg")


@pytest.fixture
def reads(monkeypatch):
    """What the vision model 'reads' on the photo (no LLM call)."""
    box: dict = {"texts": []}

    def fake_read(image, mime="image/jpeg", airport="?"):
        box["airport"] = airport
        return list(box["texts"])

    monkeypatch.setattr(vision, "read_texts", fake_read)
    monkeypatch.setattr(map_locate.cache, "get", lambda key: None)
    monkeypatch.setattr(map_locate.cache, "put", lambda *a, **kw: None)
    return box


# ---------------------------------------------------------------- which airport am I at?

@pytest.mark.parametrize("lat,lon,iata,at_airport,has_map", [
    (47.4330, 19.2610, "BUD", True, True),      # in the terminal
    (47.5000, 19.0500, "BUD", False, True),     # Budapest city centre, 17 km away
    (40.4914, -3.5916, "MAD", True, False),     # Madrid: map package built, but not offered yet (SUPPORTED_AIRPORTS)
    (38.7742, -9.1342, "LIS", True, False),     # Lisbon: no map package
])
def test_detect_airport_from_geolocation(client, lat, lon, iata, at_airport, has_map) -> None:
    r = client.get("/api/airports/detect", params={"lat": lat, "lon": lon}).json()
    assert r["airport"]["iata"] == iata
    assert r["at_airport"] is at_airport
    assert r["airport"]["has_map"] is has_map


def test_airports_with_maps(client) -> None:
    codes = [a["iata"] for a in client.get("/api/airports").json()["airports"]]
    assert "BUD" in codes


# ---------------------------------------------------------------- nearest exit after landing

def test_exits_are_derived_from_the_graph(client) -> None:
    exits = client.get("/api/airport/BUD/exits").json()
    assert exits["count"] >= 1
    assert all(e["lat"] and e["lon"] is not None for e in exits["exits"])


def test_route_from_arrival_gate_to_nearest_exit(client) -> None:
    r = client.get("/api/airport/BUD/exit-route", params={"src": "A18"}).json()
    assert r["exit"]["node_id"] == r["to_node"]
    assert r["steps"][-1] == "Exit the terminal here"
    assert r["minutes"] > 0


def test_exit_route_unknown_start_is_404(client) -> None:
    assert client.get("/api/airport/BUD/exit-route", params={"src": "nowhere"}).status_code == 404


# ---------------------------------------------------------------- photo -> position

def test_gate_photo_gives_position(client, reads) -> None:
    reads["texts"] = ["A18", "Budapest"]
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()
    assert r["confidence"] == "high"
    assert r["position"]["name"] == "A18" and r["position"]["lat"]
    assert "Budapest" in reads["airport"] and "(BUD)" in reads["airport"]


def test_one_pier_direction_sign_is_not_a_position(client, reads) -> None:
    reads["texts"] = ["To gates", "A12-A25"]
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()
    assert r["position"] is None and r["confidence"] == "low"


def test_sign_to_both_piers_means_skycourt(client, reads) -> None:
    reads["texts"] = ["A1-A19", "B1-B19"]
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()
    assert r["position"]["name"] == "SkyCourt" and r["confidence"] == "medium"


def test_neighbouring_gate_screens(client, reads) -> None:
    reads["texts"] = ["A3", "A4"]
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()
    assert r["position"]["name"] == "A3" and r["confidence"] == "medium"


def test_airport_own_name_is_not_a_position(client, reads) -> None:
    reads["texts"] = ["Üdvözli Önt a Budapest Airport"]
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()
    assert r["position"] is None


def test_terminal_lettering_landmark(client, reads) -> None:
    reads["texts"] = ["Budapest Ferihegy 2A"]
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()
    assert r["position"]["name"] == "Terminal 2A"


def test_chain_shop_without_last_position_returns_candidates(client, reads) -> None:
    reads["texts"] = ["WHSmith"]
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()
    assert r["position"] is None
    assert len(r["candidates"]) >= 2 and all(c["name"] == "WHSmith" for c in r["candidates"])


def test_chain_shop_with_last_position_picks_the_closest(client, reads) -> None:
    reads["texts"] = ["WHSmith"]
    cands = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()["candidates"]
    near = cands[-1]["node_id"]
    r = client.post("/api/airport/BUD/locate", params={"near": near}, files={"file": PHOTO}).json()
    assert r["position"]["node_id"] == near and r["confidence"] == "medium"


def test_unreadable_photo_is_low_not_500(client, monkeypatch) -> None:
    def broken(*a, **kw):
        raise RuntimeError("vision down")
    monkeypatch.setattr(vision, "read_texts", broken)
    monkeypatch.setattr(map_locate.cache, "get", lambda key: None)
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO})
    assert r.status_code == 200 and r.json()["position"] is None


# ---------------------------------------------------------------- photo + destination -> route

def test_navigate_photo_to_gate(client, reads) -> None:
    reads["texts"] = ["A18"]
    r = client.post("/api/airport/BUD/navigate", params={"dest": "A2"}, files={"file": PHOTO}).json()
    assert r["position"]["name"] == "A18"
    assert r["route"]["minutes"] > 0 and r["route"]["path"]


def test_navigate_photo_to_exit(client, reads) -> None:
    reads["texts"] = ["A18"]
    r = client.post("/api/airport/BUD/navigate", params={"dest": "exit"}, files={"file": PHOTO}).json()
    assert r["route"]["exit"]


def test_navigate_without_position_has_no_route(client, reads) -> None:
    reads["texts"] = []
    r = client.post("/api/airport/BUD/navigate", params={"dest": "A2"}, files={"file": PHOTO}).json()
    assert r["position"] is None and r["route"] is None


def test_navigate_unknown_destination_is_404(client, reads) -> None:
    r = client.post("/api/airport/BUD/navigate", params={"dest": "Z99"}, files={"file": PHOTO})
    assert r.status_code == 404


def test_airport_without_map_package_is_404(client) -> None:
    assert client.post("/api/airport/LIS/locate", files={"file": PHOTO}).status_code == 404


# ---------------------------------------------------------------- Madrid T4 package

def test_madrid_paired_gates_route_and_exit(client) -> None:
    """MAD T4 gates are paired in OSM ("H1/H3"): either number works."""
    r = client.get("/api/airport/MAD/route", params={"src": "H3", "dst": "K98"}).json()
    assert r["minutes"] > 0
    exit_route = client.get("/api/airport/MAD/exit-route", params={"src": "J51"}).json()
    assert exit_route["exit"] and exit_route["steps"][-1] == "Exit the terminal here"


def test_madrid_gate_photo(client, reads) -> None:
    reads["texts"] = ["H3"]
    r = client.post("/api/airport/MAD/locate", files={"file": PHOTO}).json()
    assert r["position"]["name"] == "H1/H3" and r["confidence"] == "high"
    assert "Madrid" in reads["airport"]


# ---------------------------------------------------------------- AI knows the current airport

TICKET = {"flight_iata": "WR2345", "from": "BUD", "to": "MAD", "date": "2026-12-20", "schengen": True}


def test_detected_airport_wins_over_ticket() -> None:
    assert passenger_airport(TICKET) == "BUD"
    assert passenger_airport(TICKET, "mad") == "MAD"


def test_landed_prompt_talks_about_the_way_out() -> None:
    assert has_landed(TICKET, "MAD") and not has_landed(TICKET, "BUD")
    p = build_system_prompt(ticket=TICKET, flight=None, location=None, needs=[], lang="en",
                            wheelchair=False, airport="MAD", airport_name="Madrid Barajas")
    assert "LANDED at MAD" in p and "baggage reclaim" in p
    before = build_system_prompt(ticket=TICKET, flight=None, location=None, needs=[], lang="en", wheelchair=False)
    assert "LANDED" not in before


# ---------------------------------------------------------------- automatic map packages

@pytest.fixture
def fake_builder(monkeypatch):
    """Builder without network: terminal search and the three tools are recorded, not run."""
    from app import config
    from app.services import airport_builder as ab

    calls: list = []
    monkeypatch.setattr(ab, "find_main_terminal", lambda lat, lon: (38.7725, -9.1302, 679, "Terminal 1"))
    monkeypatch.setattr(ab, "_tool", lambda *args: calls.append(args))
    monkeypatch.setattr(ab, "_jobs", {})

    class NowPool:                                   # run the job immediately, in this thread
        def submit(self, fn, *args):
            fn(*args)
    monkeypatch.setattr(ab, "_pool", NowPool())
    monkeypatch.setattr(config, "AUTO_BUILD_AIRPORTS", True)
    monkeypatch.setattr(config, "SUPPORTED_AIRPORTS", "*")
    return calls


def test_detect_at_airport_without_map_starts_a_build(client, fake_builder) -> None:
    r = client.get("/api/airports/detect", params={"lat": 38.7742, "lon": -9.1342}).json()
    assert r["airport"]["iata"] == "LIS"
    assert r["map_build"]["status"] in ("done", "failed", "ready")
    assert [c[0] for c in fake_builder] == ["fetch_osm.py", "build_airport_graph.py", "build_signs_osm.py"]
    assert fake_builder[0][1:] == ("LIS", "--lat", "38.7725", "--lon", "-9.1302", "--radius", "679")


def test_no_build_when_not_at_the_airport_or_map_exists(client, fake_builder) -> None:
    client.get("/api/airports/detect", params={"lat": 38.72, "lon": -9.14})        # Lisbon city, 6 km away
    client.get("/api/airports/detect", params={"lat": 47.4330, "lon": 19.2610})    # BUD has a map
    assert fake_builder == []


def test_build_endpoints(client, fake_builder) -> None:
    assert client.post("/api/airports/BUD/build").json()["status"] == "ready"
    assert client.post("/api/airports/ZZZ/build").status_code == 404
    assert client.get("/api/airports/LIS/build").json()["status"] == "none"


def test_failed_build_is_reported(client, fake_builder, monkeypatch) -> None:
    from app.services import airport_builder as ab

    def broken(*args):
        raise RuntimeError("fetch_osm.py failed: Overpass 429")
    monkeypatch.setattr(ab, "_tool", broken)
    r = client.post("/api/airports/LIS/build").json()
    assert r["status"] == "failed" and "429" in r["message"]


# ---------------------------------------------------------------- curated places <-> OSM map

def test_curated_places_linked_to_the_map(client) -> None:
    leroy = next(p for p in client.get("/api/places").json() if p["id"] == "food_leroy_skycourt")
    assert leroy["map_place_id"] and leroy["lat"] and leroy["lon"]
    on_map = client.get("/api/airport/BUD/places").json()["places"]
    assert any("food_leroy_skycourt" in (p.get("aliases") or []) for p in on_map)
    start = client.get("/api/airport/BUD/nearest", params={"lat": 47.4335, "lon": 19.261, "floor": 1}).json()
    route = client.get("/api/airport/BUD/route", params={"src": start["node_id"], "dst": "food_leroy_skycourt"})
    assert route.status_code == 200


def test_curated_names_matched_to_the_map(client) -> None:
    curated = {p["id"]: p for p in client.get("/api/places").json()}
    assert curated["cafe_soho_2a"]["map_place_id"] == "cafe_7725084344"
    assert curated["food_olearys_skycourt"]["map_place_id"] == "food_7728113091"


def test_airline_desk_is_a_landside_information_place(client) -> None:
    on_map = client.get("/api/airport/BUD/places").json()["places"]
    desk = next(p for p in on_map if "airline_desk" in (p.get("aliases") or []))
    assert desk["id"] == "info_10936755264"
    assert desk["zone"] == "landside"
    assert "shuttle" not in desk["name"].lower()


# ---------------------------------------------------------------- chat camera gets a map position

def test_chat_camera_locate_returns_map_position(client, monkeypatch) -> None:
    monkeypatch.setattr(vision, "read_texts", lambda image, mime="image/jpeg", airport="?": ["A18"])
    monkeypatch.setattr(vision.cache, "get", lambda key: None)
    r = client.post("/api/locate", files={"file": PHOTO}).json()
    assert r["airport"] == "BUD" and r["map_node_id"] and r["lat"] and r["floor"] is not None

    monkeypatch.setattr(map_locate.cache, "get", lambda key: None)
    monkeypatch.setattr(vision, "read_texts", lambda image, mime="image/jpeg", airport="?": ["H3"])
    r = client.post("/api/locate", params={"airport": "MAD"}, files={"file": PHOTO}).json()
    assert r["airport"] == "MAD" and r["map_node_id"] and r["node_id"] is None


# ---------------------------------------------------------------- display names, hotels

def test_flight_has_city_names(client) -> None:
    f = client.get("/api/flight/WR1003").json()
    assert (f["origin_city"], f["destination_city"]) == ("Budapest", "London")


def test_hotels_near_other_airport(client) -> None:
    hotels = client.get("/api/hotels", params={"airport": "MAD"}).json()
    assert hotels and all(h["distance_km"] < 3 for h in hotels)


# ---------------------------------------------------------------- AI tools on another airport's map

def test_ai_tools_use_the_current_airport_map() -> None:
    import json

    from app.ai.tools import ToolContext, run_tool
    ctx = ToolContext(airport="MAD")
    cafes = json.loads(run_tool(ctx, "find_places", {"category": "cafe"}))
    assert cafes["places"] and "OpenStreetMap" in cafes["note"]
    route = json.loads(run_tool(ctx, "route_to", {"place_id": cafes["places"][0]["id"], "from_node": "H3"}))
    assert route["minutes"] > 0
    out = json.loads(run_tool(ctx, "route_to_exit", {"from_node": "J51"}))
    assert out["steps"][-1] == "Exit the terminal here"
    assert {"type": "show_route", "to_place_id": "exit"} in ctx.actions


def test_map_only_prompt_for_airport_with_osm_map() -> None:
    p = build_system_prompt(ticket=TICKET, flight=None, location=None, needs=[], lang="en", wheelchair=False,
                            airport="MAD", airport_name="Madrid Barajas", map_only=True)
    assert "only its OpenStreetMap map" in p and "NO places" not in p


# ---------------------------------------------------------------- exits = real OSM entrances

def test_exits_are_the_named_osm_entrances(client) -> None:
    from app.services import airport_graph as ag
    names = {x["name"] for x in ag.exit_points("BUD")}
    assert {"2A Terminal Érkezés", "2B Terminal Érkezés"} <= names          # arrivals doors, not departures
    r = client.get("/api/airport/BUD/exit-route", params={"src": "gate_b4"}).json()
    assert r["exit"]["name"] == "2B Terminal Érkezés"


def test_terminal_2b_lettering(client, reads) -> None:
    reads["texts"] = ["Budapest Ferihegy 2B"]
    r = client.post("/api/airport/BUD/locate", files={"file": PHOTO}).json()
    assert r["position"]["name"] == "Terminal 2B"


def test_madrid_terminal_4_lettering_gives_entrances(client, reads) -> None:
    reads["texts"] = ["Terminal 4"]
    r = client.post("/api/airport/MAD/locate", files={"file": PHOTO}).json()
    assert r["position"] is None and len(r["candidates"]) >= 2
    near = r["candidates"][0]["node_id"]
    r = client.post("/api/airport/MAD/locate", params={"near": near}, files={"file": PHOTO}).json()
    assert r["position"]["node_id"] == near


# ---------------------------------------------------------------- bud.hu hours on the OSM map

def test_map_places_get_budhu_hours(client) -> None:
    places = client.get("/api/airport/BUD/places").json()["places"]
    enriched = [p for p in places if p.get("info_source") == "bud.hu"]
    assert len(enriched) >= 15
    assert all(p["url"].startswith("https://www.bud.hu/") and p["hours_week"] for p in enriched)


def test_sunglasses_shop_is_not_the_duty_free(client) -> None:
    """Word containment: 'Heinemann Sunglasses Sport' must not be glued onto 'Heinemann Duty Free'."""
    places = client.get("/api/airport/BUD/places").json()["places"]
    assert not any("Sunglasses" in (p.get("budhu_name") or "") for p in places)


def test_curated_heinemann_linked_via_budhu_venue(client) -> None:
    hein = next(p for p in client.get("/api/places").json() if p["id"] == "shop_heinemann_skycourt")
    assert hein["map_place_id"]


# ---------------------------------------------------------------- map page data (Front 2 renderer)

def test_map_page_data_bundled_for_bud_and_packaged_for_others(client) -> None:
    assert client.get("/map/?airport=BUD").status_code == 200
    assert client.get("/map/airports/BUD/plan_L1.png").status_code == 200          # Front 2's bundled plan
    mad = client.get("/map/airports/MAD/config.json")
    assert mad.status_code == 200 and mad.json()["name"] == "Madrid Barajas"        # backend package
    assert client.get("/map/airports/MAD/osm_pois.json").status_code == 200
    assert client.get("/map/airports/MAD/circulation.json").status_code == 404      # optional, not invented
    assert client.get("/map/airports/BUD/..%2F..%2Fapp%2Fconfig.py").status_code == 404



# ---------------------------------------------------------------- only supported airports are offered

def test_only_supported_airports_are_offered(client, monkeypatch) -> None:
    """For the hackathon only BUD is offered; other built packages stay 'in development'."""
    from app import config
    assert [a["iata"] for a in client.get("/api/airports").json()["airports"]] == ["BUD"]
    mad = client.get("/api/airports/detect", params={"lat": 40.4914, "lon": -3.5916}).json()["airport"]
    assert (mad["has_map"], mad["map_package"], mad["status"]) == (False, True, "in_development")
    assert client.get("/api/airport/MAD/config").status_code == 200          # package still served
    monkeypatch.setattr(config, "SUPPORTED_AIRPORTS", "BUD,MAD")
    assert {a["iata"] for a in client.get("/api/airports").json()["airports"]} == {"BUD", "MAD"}


def test_no_build_for_unsupported_airport(client, monkeypatch) -> None:
    from app import config
    from app.services import airport_builder as ab
    called = []
    monkeypatch.setattr(config, "AUTO_BUILD_AIRPORTS", True)
    monkeypatch.setattr(ab, "request", lambda *a, **kw: called.append(a) or {"status": "queued"})
    client.get("/api/airports/detect", params={"lat": 38.7742, "lon": -9.1342})   # Lisbon, not supported
    assert called == []


def test_control_steps_follow_the_trip_ends(client) -> None:
    """Landside -> Schengen gate: security only. Some BUD nodes right after security carry a wrong
    OSM zone (non-Schengen); that must not become 'go through passport control'."""
    from app.services import airport_graph as ag
    land = ag.nearest_node("BUD", 47.4329, 19.2605, 0)
    to_schengen = ag.route("BUD", land, "A3")["steps"]
    assert "Go through security" in to_schengen and "Go through passport control" not in to_schengen
    non_schengen_gate = next(p["id"] for p in ag.places("BUD") if p["category"] == "gate" and p.get("zone") == "airside_non_schengen")
    to_non_schengen = ag.route("BUD", land, non_schengen_gate)["steps"]
    assert "Go through security" in to_non_schengen and "Go through passport control" in to_non_schengen
    between_piers = ag.route("BUD", ag.resolve("BUD", "A3"), non_schengen_gate)["steps"]
    assert "Go through passport control" in between_piers and "Go through security" not in between_piers

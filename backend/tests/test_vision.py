""""Where am I?" matching (offline) + live photo check (skipped without key)."""
import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.ai import llm, vision
from app.main import app

PHOTOS = Path(__file__).parent / "vision_photos"


@pytest.fixture
def provisional(monkeypatch):
    """Matcher logic against the provisional registry, independent of Backend's map data."""
    from app.ai import backend_bridge
    monkeypatch.setattr(backend_bridge, "HAVE_BACKEND", False)
    vision.load_signs.cache_clear()
    yield
    vision.load_signs.cache_clear()


def node(texts):
    m = vision.match(texts)
    return (m.sign.node_id if m.sign else None), m.confidence


@pytest.mark.parametrize("texts, expected_node, expected_conf", [
    (["Gate A12"], "gate_A12", "high"),
    (["B 4"], "gate_B4", "high"),
    (["A3", "A4"], "gate_A3", "medium"),                         # neighbouring screens
    (["A3", "B20"], None, "low"),                                # contradictory
    (["To gates", "A12-A25"], None, "low"),                      # direction, not position
    (["A1–A19", "B1–B19", "Passport control"], "skycourt", "medium"),
    (["Budapest Ferihegy 2A"], "terminal_2a", "high"),
    (["Terminal 2B"], "terminal_2b", "high"),
    (["Terminal 2C"], None, "low"),                              # digits must match exactly
    (["Starbucks"], "place_starbucks_skycourt", "high"),
    (["WHSmith"], None, "low"),                                  # brand in 5 places
    (["SKYCOURT LOUNGE"], "lounge_skycourt", "high"),            # specific beats "SkyCourt"
    (["Gate A porta"], None, "low"),                             # vehicle gate, no number
    (["4", "5"], None, "low"),                                   # closed Terminal 1
    (["Platinum Lounge"], None, "low"),                          # no longer exists
    (["PLATINUM LOUNGE", "atrium"], None, "low"),                # no word-fragment matches
    ([], None, "low"),
])
def test_match(provisional, texts, expected_node, expected_conf):
    assert node(texts) == (expected_node, expected_conf)


def test_place_id_returned_for_venues(provisional):
    assert vision.match(["Starbucks"]).sign.place_id == "starbucks_skycourt"


def test_registry_is_consistent(provisional):
    signs = vision.load_signs()
    ids = [s.node_id for s in signs]
    assert len(ids) == len(set(ids)) and len([s for s in signs if s.kind == "gate"]) > 40


@pytest.mark.parametrize("texts, expected_node", [
    (["Gate A3"], "gate_a3"),              # Backend graph id
    (["A12"], None),                       # gate exists in OSM but not on our map -> no node
    (["Budapest Ferihegy 2A"], "entry_a"),
    (["Terminal 2B"], "entry_b"),
    (["A1-A19", "B1-B19"], "skycourt"),
    (["Útlevélkezelés", "Passport control"], "passport"),
])
def test_match_uses_backend_graph_nodes(texts, expected_node):
    vision.load_signs.cache_clear()
    from app.ai import backend_bridge
    m = vision.match(texts)
    nid = m.sign.node_id if m.sign else None
    assert nid == expected_node
    assert nid is None or backend_bridge.node_exists(nid)


def test_locate_endpoint(monkeypatch):
    monkeypatch.setattr(vision, "read_texts", lambda img, mime="image/jpeg": ["A3"])
    r = TestClient(app).post("/api/locate", files={"file": ("x.jpg", b"jpeg", "image/jpeg")})
    assert r.status_code == 200
    body = r.json()
    assert body["node_id"] == "gate_a3"
    assert body["place_id"] is None
    assert body["read_text"] == "A3"
    assert body["confidence"] == "high"
    # координати для карти (map-2.5d.md §B3) — опційні: лише якщо вузол їх має
    if body.get("lat") is not None:
        assert 18 < body["lon"] < 20 and 47 < body["lat"] < 49
        assert isinstance(body["floor"], int)


def test_locate_returns_no_coords_when_unknown(monkeypatch):
    """Немає вузла — немає координат, але контракт не ламається."""
    monkeypatch.setattr(vision, "read_texts", lambda img, mime="image/jpeg": ["ЩОСЬ НЕВІДОМЕ"])
    r = TestClient(app).post("/api/locate", files={"file": ("x.jpg", b"jpeg", "image/jpeg")})
    assert r.status_code == 200
    body = r.json()
    assert body["node_id"] is None
    assert body["lat"] is None and body["lon"] is None and body["floor"] is None


def test_locate_llm_down_is_low(monkeypatch):
    def boom(*a, **k):
        raise llm.LLMUnavailable("down")
    monkeypatch.setattr(llm, "generate_vision", boom)
    r = vision.locate(b"jpeg")
    assert r.node_id is None and r.confidence == "low"


@pytest.mark.skipif(not os.getenv("LLM_API_KEY"), reason="LLM_API_KEY not set")
def test_live_photos():
    labels = json.loads((PHOTOS / "labels.json").read_text())
    results = [(i["file"], vision.locate((PHOTOS / i["file"]).read_bytes()).node_id, i["expect"]) for i in labels]
    wrong = [r for r in results if r[1] not in r[2]]
    assert len(wrong) <= 2, wrong

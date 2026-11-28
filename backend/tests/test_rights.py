"""EU261 rules — deterministic, offline."""
import pytest
from fastapi.testclient import TestClient

from app.ai import mocks, rights
from app.ai import backend_bridge as back
from app.ai.rights import assess, compensation_eur, delay_compensation_eur, great_circle_km, in_scope
from app.main import app


@pytest.mark.parametrize("km, intra, eur", [
    (1500, False, 250), (1501, False, 400), (3500, False, 400), (3501, False, 600),
    (3501, True, 400),   # intra-EU over 1500 km is always €400 (Art. 7(1)(b))
])
def test_compensation_bands(km, intra, eur):
    assert compensation_eur(km, intra) == eur


@pytest.mark.parametrize("km, intra, delay, eur", [
    (1000, True, 179, None), (1000, True, 180, 250), (2000, False, 200, 400),
    (5000, False, 200, 300),  # >3500 km non-EU, 3-4h -> 50%
    (5000, False, 240, 600),
])
def test_delay_compensation(km, intra, delay, eur):
    assert delay_compensation_eur(km, intra, delay) == eur


def test_distances_great_circle():
    assert 1480 < great_circle_km("BUD", "LTN") < 1500
    assert 3900 < great_circle_km("BUD", "DXB") < 4100
    assert great_circle_km("BUD", "XXX") is None


def test_scope():
    assert in_scope("BUD", "DXB", "EK") is True       # departs EU: any airline
    assert in_scope("DXB", "BUD", "EK") is False      # arrives EU on non-EU airline
    assert in_scope("DXB", "BUD", "W6") is True       # arrives EU on EU airline
    assert in_scope("DXB", "BUD", "ZZ") is None       # unknown airline


def flight(**kw):
    return {"flight_iata": "W62269", "from": "BUD", "to": "LTN", **kw}


def test_cancelled_short_haul():
    r = assess(flight(status="cancelled"))
    assert r.compensation_eur == 250
    assert any("Art. 8" in c for c in r.care) and any("Art. 9(1)(a)" in c for c in r.care)
    assert any("extraordinary" in c for c in r.conditions)
    assert {"Article 5", "Article 7", "Article 8", "Article 9"} <= {s.title.split(", ")[1].split(" –")[0] for s in r.sources}
    assert "may be entitled" in r.summary


def test_cancelled_long_haul_and_intra_eu():
    assert assess({"flight_iata": "EK1", "status": "cancelled", "from": "BUD", "to": "DXB"}).compensation_eur == 600
    assert assess({"flight_iata": "W61", "status": "cancelled", "from": "BUD", "to": "FNC"}).compensation_eur == 400


def test_cancelled_with_two_weeks_notice_no_compensation():
    r = assess(flight(status="cancelled"), notice_days=20)
    assert r.compensation_eur is None and r.care  # care/refund choice still listed


def test_delay_below_care_threshold():
    r = assess(flight(status="delayed", delay_min=90))
    assert r.compensation_eur is None and r.care == []
    assert any("2 hours" in c for c in r.conditions)


def test_delay_care_and_compensation():
    r = assess(flight(status="delayed", delay_min=200))
    assert r.compensation_eur == 250 and any("meals" in c for c in r.care)
    assert not any("refund" in c for c in r.care)


def test_delay_five_hours_refund():
    r = assess(flight(status="delayed", delay_min=310))
    assert any("refund" in c for c in r.care)


def test_no_disruption():
    r = assess(flight(status="scheduled"))
    assert r.compensation_eur is None and r.care == [] and "No disruption" in r.summary


def test_prm_adds_assistance():
    r = assess(flight(status="cancelled"), prm=True)
    assert any("1107/2006" in c for c in r.care)
    assert any("1107/2006" in s.title for s in r.sources)


def test_out_of_scope():
    r = assess({"flight_iata": "EK2", "status": "cancelled", "from": "DXB", "to": "JFK"})
    assert r.compensation_eur is None and "does not seem to apply" in r.summary


def test_endpoint_matches_flight_distance():
    back.set_demo_flight("W62269", status="cancelled")
    try:
        f = back.get_flight("W62269")
        expected = compensation_eur(f["distance_km"], True) if f.get("distance_km") else None
        r = TestClient(app).get("/api/rights", params={"flight_iata": "W62269", "prm": True})
        assert r.status_code == 200 and r.json()["compensation_eur"] == expected
        assert any("1107/2006" in s["title"] for s in r.json()["sources"])
    finally:
        back.clear_demo()


def test_translation_failure_keeps_english(monkeypatch):
    monkeypatch.setattr(rights, "_translate", lambda payload, lang: '{"summary": "x 999", "care": [], "conditions": []}')
    r = assess(flight(status="cancelled"))
    assert rights.localize(r, "uk") == r   # numbers changed -> rejected

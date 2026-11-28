"""Mock flights follow the ticket's route and report past flights as departed."""
from __future__ import annotations

from datetime import datetime, timedelta

import pytest

from app.services import flights
from app.services.geo import BUDAPEST

# BUD -> LIS on a flight number whose old hash-picked mock route was BUD -> BCN
LIS_RAW = "M1TEST/ALEX           EABC123 BUDLISFR 1234 332Y014C00011 "


@pytest.fixture(autouse=True)
def clean_routes(monkeypatch) -> None:
    monkeypatch.setattr(flights, "_ROUTES", dict(flights._ROUTES))
    flights._CACHE.clear()
    yield
    flights._CACHE.clear()


def test_scanned_ticket_route_is_the_flight_route(client) -> None:
    ticket = client.post("/api/ticket/parse", json={"raw": LIS_RAW}).json()
    assert (ticket["from"], ticket["to"]) == ("BUD", "LIS")

    flight = client.get("/api/flight/FR1234").json()
    assert flight["origin"] == "BUD"
    assert flight["destination"] == "LIS"
    assert flight["schengen"] is True
    assert flight["gate"].startswith("A")
    assert flight["distance_km"] > 2000          # BUD-LIS is ~2,500 km, BUD-BCN ~1,500


def test_route_from_query_params(client) -> None:
    flight = client.get("/api/flight/LH1337", params={"from": "BUD", "to": "LTN"}).json()
    assert (flight["origin"], flight["destination"]) == ("BUD", "LTN")
    assert flight["schengen"] is False
    assert flight["gate"].startswith("B")


def test_unknown_route_is_not_invented(client) -> None:
    flight = client.get("/api/flight/ZZ4321").json()
    assert flight["destination"] is None
    assert flight["schengen"] is None
    assert flight["gate"] is None


def test_demo_flight_route_known_without_ticket(client) -> None:
    flight = client.get("/api/flight/W62269").json()
    assert flight["destination"] == "LTN"


def test_past_ticket_flight_has_departed(client) -> None:
    yesterday = (datetime.now(BUDAPEST) - timedelta(days=1)).date().isoformat()
    flight = client.get("/api/flight/W62269", params={"date": yesterday}).json()
    assert flight["status"] == "departed"


def test_today_flight_is_not_departed(client) -> None:
    today = datetime.now(BUDAPEST).date().isoformat()
    flight = client.get("/api/flight/W62269", params={"date": today}).json()
    assert flight["status"] == "scheduled"


def test_rescheduled_past_flight_is_not_departed(client) -> None:
    """A flight moved to a later time is reported by its new status, not as departed."""
    yesterday = (datetime.now(BUDAPEST) - timedelta(days=1)).date().isoformat()
    client.post("/api/demo/flight", json={"flight_iata": "W62269", "status": "delayed", "delay_min": 2000})
    flight = client.get("/api/flight/W62269", params={"date": yesterday}).json()
    assert flight["status"] == "delayed"


# --------------------------------------------------------------------------- #
#  AviationStack: real response shape (airport is a name, the code is in "iata";
#  times are airport-local with a +00:00 suffix; free plan has no flight_date)
# --------------------------------------------------------------------------- #
def _aviationstack_row(flight_date: str, status: str = "landed") -> dict:
    return {
        "flight_date": flight_date,
        "flight_status": status,
        "departure": {"airport": "Liszt Ferenc International", "iata": "BUD", "terminal": "2B", "gate": "A18",
                      "delay": 3, "scheduled": f"{flight_date}T06:30:00+00:00",
                      "estimated": f"{flight_date}T06:30:00+00:00"},
        "arrival": {"airport": "Kastrup", "iata": "CPH"},
        "flight": {"number": "2251", "iata": "W62251"},
    }


@pytest.fixture
def aviationstack(monkeypatch):
    import httpx

    from app import config

    sent: dict = {}
    rows: list = []

    class FakeResponse:
        status_code = 200

        def json(self):
            return {"data": rows}

    async def fake_get(self, url, params=None, **kwargs):
        sent.update(params or {})
        return FakeResponse()

    monkeypatch.setattr(config, "AVIATIONSTACK_KEY", "test-key")
    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    return sent, rows


def test_aviationstack_real_shape(aviationstack) -> None:
    import asyncio

    sent, rows = aviationstack
    rows.append(_aviationstack_row("2026-11-28"))
    status = asyncio.run(flights._fetch_aviationstack("W62251", None))
    assert (status.origin, status.destination) == ("BUD", "CPH")
    assert status.status == "departed"
    assert status.gate == "A18"
    assert status.scheduled_dep == "2026-11-28T06:30+01:00"   # local BUD time, not UTC


def test_aviationstack_picks_ticket_date_without_flight_date_param(aviationstack) -> None:
    import asyncio

    sent, rows = aviationstack
    rows.extend([_aviationstack_row("2026-11-28"), _aviationstack_row("2026-11-27")])
    status = asyncio.run(flights._fetch_aviationstack("W62251", "2026-11-27"))
    assert "flight_date" not in sent
    assert status.scheduled_dep.startswith("2026-11-27")

    assert asyncio.run(flights._fetch_aviationstack("W62251", "2026-11-01")) is None


def test_broken_provider_falls_back_to_mock(monkeypatch) -> None:
    import asyncio

    from app import config

    async def broken(*args, **kwargs):
        raise AttributeError("unexpected payload")

    monkeypatch.setattr(config, "FLIGHT_MODE", "live")
    monkeypatch.setattr(flights, "_fetch_live", broken)
    monkeypatch.setattr(flights, "_fetch_aviationstack", broken)
    status = asyncio.run(flights.get_flight("W62269"))
    assert status.source == "mock"

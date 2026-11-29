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
    [status] = asyncio.run(flights._fetch_aviationstack("W62251", None))
    assert (status.origin, status.destination) == ("BUD", "CPH")
    assert status.status == "departed"
    assert status.gate == "A18"
    assert status.scheduled_dep == "2026-11-28T06:30+01:00"   # local BUD time, not UTC
    assert "flight_date" not in sent                          # free plan rejects it


# --------------------------------------------------------------------------- #
#  Saved live data: one API call per flight, then served from disk
# --------------------------------------------------------------------------- #
@pytest.fixture
def live(monkeypatch):
    """Live mode with a counting fake AviationStack (AeroDataBox has no key)."""
    from app import config

    calls: list = []
    rows: list = [_aviationstack_row("2026-11-28"), _aviationstack_row("2026-11-27")]

    async def fake_aviationstack(flight_iata, dep_date):
        calls.append((flight_iata, dep_date))
        return [flights._parse_aviationstack(r, flight_iata) for r in rows]

    monkeypatch.setattr(config, "FLIGHT_MODE", "live")
    monkeypatch.setattr(config, "AERODATABOX_KEY", "")
    monkeypatch.setattr(flights, "_fetch_aviationstack", fake_aviationstack)
    return calls


def _get(flight: str, day: str | None = None):
    import asyncio

    flights._CACHE.clear()                      # skip the short in-memory cache
    return asyncio.run(flights.get_flight(flight, day))


def test_live_flight_fetched_once_then_saved(live) -> None:
    assert _get("W62251", "2026-11-28").source == "AviationStack"
    assert _get("W62251", "2026-11-28").destination == "CPH"
    assert _get("W62251", "2026-11-27").scheduled_dep.startswith("2026-11-27")   # same response
    assert len(live) == 1


def test_saved_flights_survive_restart(live, monkeypatch) -> None:
    from app.services import flight_store

    _get("W62251", "2026-11-28")
    monkeypatch.setattr(flight_store, "_LOADED_FROM", None)   # as after a backend restart
    monkeypatch.setattr(flight_store, "_DATA", {})
    assert _get("W62251", "2026-11-28").source == "AviationStack"
    assert len(live) == 1


def test_flight_missing_that_day_is_saved_too(live) -> None:
    """Live mode does not invent a flight: not in the API that day -> FlightNotFound (404),
    and the miss is saved, so the API is not asked again."""
    for _ in range(2):
        with pytest.raises(flights.FlightNotFound):
            _get("W62251", "2026-11-01")
    assert len(live) == 1


def test_failing_provider_is_not_retried_at_once(monkeypatch) -> None:
    from app import config

    calls: list = []

    async def failing(flight_iata, dep_date):
        calls.append(flight_iata)
        return None                              # HTTP 403 / 429 / network error

    monkeypatch.setattr(config, "FLIGHT_MODE", "live")
    monkeypatch.setattr(config, "AERODATABOX_KEY", "test-key")
    monkeypatch.setattr(flights, "_fetch_live", failing)
    monkeypatch.setattr(flights, "_fetch_aviationstack", failing)
    for _ in range(2):
        with pytest.raises(flights.FlightProviderUnavailable):   # 503, not an invented flight
            _get("W62251", "2026-11-28")
    assert len(calls) == 2                       # each provider once, not on every request


def test_broken_provider_is_unavailable_not_invented(monkeypatch) -> None:
    import asyncio

    from app import config

    async def broken(*args, **kwargs):
        raise AttributeError("unexpected payload")

    monkeypatch.setattr(config, "FLIGHT_MODE", "live")
    monkeypatch.setattr(config, "AERODATABOX_KEY", "test-key")
    monkeypatch.setattr(flights, "_fetch_live", broken)
    monkeypatch.setattr(flights, "_fetch_aviationstack", broken)
    with pytest.raises(flights.FlightProviderUnavailable):
        asyncio.run(flights.get_flight("W62269"))
    assert asyncio.run(flights.get_flight("WR2345")).source == "test"      # test flights still work


def test_aerodatabox_real_shape() -> None:
    """AeroDataBox: flight status on the top level, no delay field, number with a space."""
    item = {
        "number": "W6 2251", "status": "Arrived",
        "departure": {"airport": {"iata": "BUD"}, "scheduledTime": {"local": "2026-11-28 06:30+01:00"},
                      "revisedTime": {"local": "2026-11-28 06:34+01:00"}, "terminal": "2B", "gate": "A18"},
        "arrival": {"airport": {"iata": "CPH"}},
    }
    status = flights._parse_aerodatabox(item, "W62251")
    assert status.flight_iata == "W62251"
    assert status.status == "departed"
    assert (status.origin, status.destination, status.gate) == ("BUD", "CPH", "A18")
    assert status.delay_min == 4
    assert status.estimated_dep == "2026-11-28T06:34+01:00"


# --------------------------------------------------------------------------- #
#  Test flight WR2345 (data/test_flights.json): free, never sent to flight APIs
# --------------------------------------------------------------------------- #
def test_stub_flight_never_calls_the_apis(monkeypatch) -> None:
    from app import config

    async def must_not_be_called(*args, **kwargs):
        raise AssertionError("flight API called for a test flight")

    monkeypatch.setattr(config, "FLIGHT_MODE", "live")
    monkeypatch.setattr(flights, "_fetch_live", must_not_be_called)
    monkeypatch.setattr(flights, "_fetch_aviationstack", must_not_be_called)
    status = _get("WR2345", "2026-12-20")
    assert status.source == "test"
    assert (status.origin, status.destination, status.gate) == ("BUD", "MAD", "A3")
    assert status.scheduled_dep == "2026-12-20T14:30+01:00"
    assert status.schengen is True and status.distance_km > 1900


def test_stub_ticket_scans_to_the_stub_flight(client) -> None:
    raw = "M1TEST/ALEX           EDEMO123BUDMADWR 02345354Y012A00011"
    ticket = client.post("/api/ticket/parse", json={"raw": raw}).json()
    assert (ticket["flight_iata"], ticket["from"], ticket["to"], ticket["date"]) == ("WR2345", "BUD", "MAD", "2026-12-20")
    flight = client.get("/api/flight/WR2345", params={"date": ticket["date"]}).json()
    assert flight["source"] == "test" and flight["destination"] == "MAD"


def test_demo_switch_works_on_the_stub(client) -> None:
    r = client.post("/api/demo/flight", json={"flight_iata": "WR2345", "status": "delayed", "delay_min": 150})
    assert r.json()["destination"] == "MAD"
    flight = client.get("/api/flight/WR2345").json()
    assert flight["status"] == "delayed" and flight["delay_min"] == 150
    assert flight["estimated_dep"] == "2026-12-20T17:00+01:00"


# --------------------------------------------------------------------------- #
#  Fields the new app reads: arrival times, take-off time, boarding 40 min before
# --------------------------------------------------------------------------- #
def test_mock_flight_has_arrival_and_boarding_40_min_before(client) -> None:
    flight = client.get("/api/flight/LH1337", params={"from": "BUD", "to": "MAD"}).json()
    dep = datetime.fromisoformat(flight["scheduled_dep"])
    arr = datetime.fromisoformat(flight["scheduled_arr"])
    assert 150 <= (arr - dep).total_seconds() / 60 <= 210          # BUD-MAD ~ 3 h
    assert flight["estimated_arr"] == flight["scheduled_arr"]
    assert dep - datetime.fromisoformat(flight["boarding_start"]) == timedelta(minutes=40)
    assert flight["actual_dep"] is None


def test_delay_moves_arrival_and_departed_has_take_off_time(client) -> None:
    client.post("/api/demo/flight", json={"flight_iata": "WR2345", "status": "delayed", "delay_min": 60})
    flight = client.get("/api/flight/WR2345").json()
    assert flight["scheduled_arr"] == "2026-12-20T17:35+01:00"
    assert flight["estimated_arr"] == "2026-12-20T18:35+01:00"

    client.post("/api/demo/flight", json={"flight_iata": "WR2345", "status": "departed"})
    flight = client.get("/api/flight/WR2345").json()
    assert flight["actual_dep"] == flight["estimated_dep"]


def test_unknown_route_has_no_arrival(client) -> None:
    assert client.get("/api/flight/ZZ4321").json()["scheduled_arr"] is None


def test_demo_switch_can_be_reset_for_one_flight(client) -> None:
    client.post("/api/demo/flight", json={"flight_iata": "WR2345", "status": "cancelled"})
    client.post("/api/demo/flight", json={"flight_iata": "W62269", "status": "cancelled"})
    assert client.delete("/api/demo/flight/wr2345").json() == {"cleared": 1}
    assert client.get("/api/flight/WR2345").json()["status"] == "scheduled"
    assert client.get("/api/flight/W62269").json()["status"] == "cancelled"   # others untouched


def test_demo_time_shift_moves_boarding_and_arrival(client) -> None:
    """The app's "… to boarding" tap: departure moved to soon, arrival keeps the flight length."""
    soon = (datetime.now(BUDAPEST) + timedelta(minutes=65)).replace(second=0, microsecond=0)
    client.post("/api/demo/flight", json={"flight_iata": "WR2345", "status": "scheduled",
                                          "scheduled_dep": soon.isoformat()})
    flight = client.get("/api/flight/WR2345", params={"date": "2026-12-20"}).json()
    dep = datetime.fromisoformat(flight["scheduled_dep"])
    assert dep == soon
    assert datetime.fromisoformat(flight["boarding_start"]) == soon - timedelta(minutes=40)
    assert datetime.fromisoformat(flight["scheduled_arr"]) - dep == timedelta(hours=3, minutes=5)


# --------------------------------------------------------------------------- #
#  Test flights WR1001…WR1005: disruption scenarios, times relative to backend start
# --------------------------------------------------------------------------- #
def test_disruption_test_flights(client) -> None:
    now = datetime.now(BUDAPEST)
    get = lambda code: client.get(f"/api/flight/{code}").json()           # noqa: E731
    dep = lambda f, key="scheduled_dep": datetime.fromisoformat(f[key])   # noqa: E731

    cancelled = get("WR1001")
    assert cancelled["status"] == "cancelled" and cancelled["estimated_dep"] is None
    assert cancelled["boarding_start"] is None and dep(cancelled) > now

    two_h = get("WR1002")
    assert two_h["status"] == "delayed" and two_h["delay_min"] == 120
    assert dep(two_h, "estimated_dep") - dep(two_h) == timedelta(hours=2)

    thirty_h = get("WR1003")
    assert thirty_h["delay_min"] == 1800 and thirty_h["schengen"] is False and thirty_h["gate"].startswith("B")
    assert dep(thirty_h, "estimated_dep") - dep(thirty_h) == timedelta(hours=30)

    yesterday = (now - timedelta(days=1)).date()
    departed = get("WR1004")
    assert departed["status"] == "departed" and departed["actual_dep"]
    assert dep(departed).date() == yesterday

    old_cancelled = get("WR1005")
    assert old_cancelled["status"] == "cancelled" and dep(old_cancelled).date() == yesterday
    for code in ("WR1001", "WR1002", "WR1003", "WR1004", "WR1005"):
        assert get(code)["source"] == "test"


def test_disruption_test_flights_rights(client) -> None:
    rights = lambda code: client.get("/api/rights", params={"flight_iata": code}).json()   # noqa: E731
    assert rights("WR1001")["compensation_eur"] == 400      # cancelled, BUD-BCN 1,522 km (> 1,500)
    assert rights("WR1002")["compensation_eur"] is None     # 2 h late: care (meals), no compensation
    assert rights("WR1003")["compensation_eur"] == 250      # 30 h late, BUD-LTN 1,491 km
    assert rights("WR1004")["compensation_eur"] is None     # left on time yesterday
    assert rights("WR1005")["compensation_eur"] == 250      # cancelled yesterday, BUD-FCO 837 km

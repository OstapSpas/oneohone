"""Розклад 100E (GTFS/curated) і фолбек провайдерів рейсу."""
from __future__ import annotations

import pytest

from app.services import flights, gtfs


# --------------------------------------------------------------------------- #
#  GTFS / curated-розклад 100E
# --------------------------------------------------------------------------- #
def test_gtfs_file_is_generated():
    data = gtfs.load()
    assert data, "data/gtfs_100e.json відсутній — запустіть python -m app.services.gtfs build"
    assert "100E" in data["routes"]


def test_gtfs_100e_has_full_day_schedule():
    entry = gtfs.load()["routes"]["100E"]
    # 100E ходить цілодобово: ~81 відправлення на добу
    assert entry["departure_count"] >= 60
    assert entry["runs_24h"] is True


def test_gtfs_headways_are_denser_during_day_than_night():
    """Вдень 100E ходить частіше, ніж уночі — це реальна властивість розкладу."""
    secs = gtfs.load()["routes"]["100E"]["departures_seconds"]

    def count_between(start_h: int, end_h: int) -> int:
        return sum(1 for s in secs if start_h * 3600 <= s < end_h * 3600)

    day = count_between(10, 18)   # 8 годин вдень
    night = count_between(0, 5)   # 5 годин уночі
    assert day / 8 > night / 5, "вдень інтервал має бути меншим"


def test_next_departures_returns_requested_count():
    out = gtfs.next_departures("100E", count=3, now_hm="12:00")
    assert len(out) == 3
    assert all(isinstance(t, str) and ":" in t for t in out)


def test_next_departures_after_last_flight_rolls_to_next_day():
    """Після останнього рейсу доби показуємо ранкові — без падіння."""
    out = gtfs.next_departures("100E", count=3, now_hm="23:59")
    assert len(out) == 3


def test_next_departures_unknown_route_returns_empty():
    assert gtfs.next_departures("999Z", count=3) == []


def test_transit_endpoint_uses_gtfs_schedule(client):
    r = client.get("/api/transit", params={"lat": 47.4337, "lon": 19.2617})
    assert r.status_code == 200
    options = r.json()["options"]
    assert options[0]["mode"] == "bus"
    departures = options[0]["nearest_stop"]["next_departures"]
    assert len(departures) == 3
    # з реальним розкладом у тексті немає позначки «орієнтовний»
    assert "орієнтовний" not in options[0]["description"]


# --------------------------------------------------------------------------- #
#  Фолбек провайдерів рейсу: AeroDataBox -> AviationStack -> mock
# --------------------------------------------------------------------------- #
@pytest.fixture(autouse=True)
def clear_flight_cache_and_demo():
    flights._CACHE.clear()
    flights.clear_demo_overrides()
    yield
    flights._CACHE.clear()
    flights.clear_demo_overrides()


def test_live_mode_falls_back_to_mock_without_keys(monkeypatch):
    """Без ключів обидва провайдери повертають None -> mock. Ніякого 500."""
    import asyncio

    from app import config

    monkeypatch.setattr(config, "FLIGHT_MODE", "live")
    monkeypatch.setattr(config, "AERODATABOX_KEY", "")
    monkeypatch.setattr(config, "AVIATIONSTACK_KEY", "")

    status = asyncio.run(flights.get_flight("W62269", "2026-06-22"))
    assert status.source == "mock"
    assert status.flight_iata == "W62269"


def test_aviationstack_used_when_aerodatabox_fails(monkeypatch):
    """AeroDataBox віддав None -> має спрацювати AviationStack."""
    import asyncio

    from app import config

    monkeypatch.setattr(config, "FLIGHT_MODE", "live")
    monkeypatch.setattr(config, "AVIATIONSTACK_KEY", "test-key")

    async def no_aerodatabox(*args, **kwargs):
        return None

    async def fake_aviationstack(flight_iata, dep_date):
        return [flights.FlightStatus(
            flight_iata="W62269",
            status="delayed",
            scheduled_dep="2026-06-22T15:40:00+02:00",
            estimated_dep="2026-06-22T16:25:00+02:00",
            delay_min=45,
            source="AviationStack",
            updated_at="2026-06-22T10:00:00+02:00",
        )]

    monkeypatch.setattr(flights, "_fetch_live", no_aerodatabox)
    monkeypatch.setattr(flights, "_fetch_aviationstack", fake_aviationstack)

    status = asyncio.run(flights.get_flight("W62269", "2026-06-22"))
    assert status.source == "AviationStack"
    assert status.delay_min == 45


def test_aviationstack_returns_none_without_key(monkeypatch):
    import asyncio

    from app import config

    monkeypatch.setattr(config, "AVIATIONSTACK_KEY", "")
    assert asyncio.run(flights._fetch_aviationstack("W62269", None)) is None


def test_aviationstack_returns_none_for_bad_flight_code(monkeypatch):
    import asyncio

    from app import config

    monkeypatch.setattr(config, "AVIATIONSTACK_KEY", "test-key")
    assert asyncio.run(flights._fetch_aviationstack("X", None)) is None

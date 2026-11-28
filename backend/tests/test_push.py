"""F12 (бонус) — push-сповіщення."""
from __future__ import annotations

import pytest

from app.services import push


@pytest.fixture(autouse=True)
def clean_push_state():
    push.clear()
    yield
    push.clear()


def test_register_and_watchers(client):
    r = client.post(
        "/api/push/register",
        json={"expo_push_token": "ExponentPushToken[abc123]", "flight_iata": "w62269"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["registered"] is True
    assert body["flight_iata"] == "W62269"  # нормалізується у верхній регістр
    assert body["watchers"] == 1

    r2 = client.get("/api/push/watchers")
    assert r2.json()["watchers"]["W62269"] == 1


def test_register_two_devices_same_flight(client):
    for token in ("ExponentPushToken[a]", "ExponentPushToken[b]"):
        client.post(
            "/api/push/register",
            json={"expo_push_token": token, "flight_iata": "W62269"},
        )
    assert client.get("/api/push/watchers").json()["watchers"]["W62269"] == 2


def test_register_requires_token(client):
    r = client.post(
        "/api/push/register",
        json={"expo_push_token": "   ", "flight_iata": "W62269"},
    )
    assert r.status_code == 400


def test_register_requires_flight(client):
    r = client.post(
        "/api/push/register",
        json={"expo_push_token": "ExponentPushToken[x]", "flight_iata": "  "},
    )
    assert r.status_code == 400


def test_unregister(client):
    client.post(
        "/api/push/register",
        json={"expo_push_token": "ExponentPushToken[a]", "flight_iata": "W62269"},
    )
    r = client.request(
        "DELETE",
        "/api/push/register",
        params={"expo_push_token": "ExponentPushToken[a]", "flight_iata": "W62269"},
    )
    assert r.status_code == 200
    assert r.json()["remaining"] == 0


def test_message_for_cancelled_flight():
    from app.models.schemas import FlightStatus

    status = FlightStatus(
        flight_iata="W62269",
        status="cancelled",
        scheduled_dep="2026-06-22T15:40:00+02:00",
        delay_min=0,
        source="mock",
        updated_at="2026-06-22T10:00:00+02:00",
    )
    message = push.build_message(status)
    assert message is not None
    assert "скасовано" in message["title"].lower()
    assert message["data"]["status"] == "cancelled"
    assert message["data"]["flight_iata"] == "W62269"


def test_message_for_delayed_flight_includes_minutes():
    from app.models.schemas import FlightStatus

    status = FlightStatus(
        flight_iata="W62269",
        status="delayed",
        scheduled_dep="2026-06-22T15:40:00+02:00",
        estimated_dep="2026-06-22T16:25:00+02:00",
        delay_min=45,
        gate="A12",
        source="mock",
        updated_at="2026-06-22T10:00:00+02:00",
    )
    message = push.build_message(status)
    assert message is not None
    assert "45" in message["body"]


def test_no_message_for_normal_status():
    from app.models.schemas import FlightStatus

    status = FlightStatus(
        flight_iata="W62269",
        status="scheduled",
        scheduled_dep="2026-06-22T15:40:00+02:00",
        source="mock",
        updated_at="2026-06-22T10:00:00+02:00",
    )
    assert push.build_message(status) is None


def test_status_changed_detects_transition():
    from app.models.schemas import FlightStatus

    def mk(status_value: str) -> FlightStatus:
        return FlightStatus(
            flight_iata="W62269",
            status=status_value,
            scheduled_dep="2026-06-22T15:40:00+02:00",
            source="mock",
            updated_at="2026-06-22T10:00:00+02:00",
        )

    assert push.status_changed(mk("cancelled")) is True   # перший раз — зміна
    assert push.status_changed(mk("cancelled")) is False  # повтор — не зміна
    assert push.status_changed(mk("delayed")) is True     # інший статус — зміна


def test_notify_without_watchers_makes_no_request(monkeypatch):
    """Якщо підписників немає — жодного мережевого виклику."""
    import asyncio

    from app.models.schemas import FlightStatus

    def boom(*args, **kwargs):
        raise AssertionError("мережа не має викликатись без підписників")

    monkeypatch.setattr(push.httpx, "AsyncClient", boom)

    status = FlightStatus(
        flight_iata="XX9999",
        status="cancelled",
        scheduled_dep="2026-06-22T15:40:00+02:00",
        source="mock",
        updated_at="2026-06-22T10:00:00+02:00",
    )
    result = asyncio.run(push.notify_flight(status, force=True))
    assert result["sent"] == 0
    assert "підписників" in result["reason"]


def test_notify_sends_to_expo_when_watchers_exist(monkeypatch):
    """З підписником — рівно один POST на exp.host з правильним payload."""
    import asyncio

    from app.models.schemas import FlightStatus

    calls: list[dict] = []

    class FakeResponse:
        status_code = 200

        @staticmethod
        def json():
            return {"data": [{"status": "ok", "id": "ticket-1"}]}

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, json=None, headers=None):
            calls.append({"url": url, "json": json, "headers": headers})
            return FakeResponse()

    monkeypatch.setattr(push.httpx, "AsyncClient", FakeClient)
    push.register("ExponentPushToken[abc]", "W62269")

    status = FlightStatus(
        flight_iata="W62269",
        status="cancelled",
        scheduled_dep="2026-06-22T15:40:00+02:00",
        source="mock",
        updated_at="2026-06-22T10:00:00+02:00",
    )
    result = asyncio.run(push.notify_flight(status, force=True))

    assert result["sent"] == 1
    assert result["failed"] == 0
    assert len(calls) == 1
    assert calls[0]["url"] == "https://exp.host/--/api/v2/push/send"
    payload = calls[0]["json"]
    assert len(payload) == 1
    assert payload[0]["to"] == "ExponentPushToken[abc]"
    assert payload[0]["data"]["status"] == "cancelled"


def test_notify_survives_expo_outage(monkeypatch):
    """Expo недоступний — API все одно відповідає, без 500."""
    import asyncio

    import httpx as real_httpx

    from app.models.schemas import FlightStatus

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            raise real_httpx.ConnectTimeout("expo down")

    monkeypatch.setattr(push.httpx, "AsyncClient", FakeClient)
    push.register("ExponentPushToken[abc]", "W62269")

    status = FlightStatus(
        flight_iata="W62269",
        status="cancelled",
        scheduled_dep="2026-06-22T15:40:00+02:00",
        source="mock",
        updated_at="2026-06-22T10:00:00+02:00",
    )
    result = asyncio.run(push.notify_flight(status, force=True))
    assert result["sent"] == 0
    assert result["failed"] == 1
    assert "reason" in result


def test_demo_flight_does_not_500_when_push_fails(client, monkeypatch):
    """Головна вимога F12: демо-перемикач не ламається через пуш."""
    import httpx as real_httpx

    client.post(
        "/api/push/register",
        json={"expo_push_token": "ExponentPushToken[abc]", "flight_iata": "W62269"},
    )

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            raise real_httpx.ConnectTimeout("expo down")

    monkeypatch.setattr(push.httpx, "AsyncClient", FakeClient)

    r = client.post(
        "/api/demo/flight",
        json={"flight_iata": "W62269", "status": "cancelled"},
    )
    assert r.status_code == 200
    assert r.json()["status"] == "cancelled"


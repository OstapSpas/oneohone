"""Shared test fixtures (backend + AI)."""
from __future__ import annotations

import os

import httpx
import pytest
from fastapi.testclient import TestClient

from app import config
from app.ai import cache
from app.main import app
from app.services import flights

DEMO_RAW = "M1HRECHKOVSKYI/IVAN   EDEMO123BUDLTNW6 02269332Y012A00011"


def _needs_llm(item: pytest.Item) -> bool:
    return any(m.name == "skipif" and "LLM_API_KEY" in str(m.kwargs.get("reason", ""))
               for m in item.iter_markers())


def _gateway_reachable() -> bool:
    base = os.getenv("LLM_BASE_URL", "").rstrip("/")
    if not base or not os.getenv("LLM_API_KEY"):
        return False
    try:
        httpx.get(f"{base}/models", headers={"Authorization": f"Bearer {os.getenv('LLM_API_KEY')}"}, timeout=5)
    except httpx.HTTPError:
        return False
    return True


def pytest_collection_modifyitems(config, items) -> None:
    """Live LLM tests are skipped, not failed, when the key is set but the gateway is down."""
    live = [item for item in items if _needs_llm(item)]
    if not live or not os.getenv("LLM_API_KEY") or _gateway_reachable():
        return
    skip = pytest.mark.skip(reason="LLM gateway unreachable")
    for item in live:
        item.add_marker(skip)


@pytest.fixture(scope="session")
def client() -> TestClient:
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def reset_demo_state(monkeypatch, tmp_path) -> None:
    """Every test starts in flight mock mode (tests opt into "live" themselves) with its own
    empty saved-flights file, with clean
    demo flight overrides, an empty AI memory cache and no demo cache file."""
    monkeypatch.setattr(config, "FLIGHT_MODE", "mock")   # never spend live API quota in tests
    monkeypatch.setattr(config, "AUTO_BUILD_AIRPORTS", False)   # never download OSM in tests
    monkeypatch.setattr(config, "FLIGHT_STORE_PATH", str(tmp_path / "flights_live.json"))
    flights._PROVIDER_DOWN_UNTIL.clear()
    monkeypatch.delenv("DEMO_MODE", raising=False)
    monkeypatch.delenv("DEMO_RECORD", raising=False)
    flights.clear_demo_overrides()
    cache.clear_memory()
    yield
    flights.clear_demo_overrides()
    cache.clear_memory()


@pytest.fixture
def demo_raw() -> str:
    return DEMO_RAW

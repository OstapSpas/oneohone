import pytest

from app.ai import cache


@pytest.fixture(autouse=True)
def _fresh_cache(monkeypatch):
    """Each test starts with an empty memory cache and no demo cache."""
    monkeypatch.delenv("DEMO_MODE", raising=False)
    monkeypatch.delenv("DEMO_RECORD", raising=False)
    cache.clear_memory()
    yield
    cache.clear_memory()

"""Answer cache for AI endpoints — so the live demo never hits a rate limit.

Two layers:
  1. memory: every answer, TTL AI_CACHE_TTL_S (default 900 s); identical requests within
     the TTL don't call the LLM again.
  2. demo file (app/ai/demo_cache.json): used when DEMO_MODE=1, no TTL. Fill it before the
     pitch with `python scripts/demo_check.py --record`; then the demo works even if the
     LLM gateway is down.

Keys are a hash of the normalized request + context (question, lang, flight status / gate /
delay, location, needs, recent history) — when the flight is switched to "cancelled",
the key changes, so stale answers are never reused.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import threading
import time
import unicodedata
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)

DEMO_FILE = Path(__file__).parent / "demo_cache.json"
_lock = threading.Lock()
_memory: dict[str, tuple[float, Any]] = {}


def _ttl() -> float:
    return float(os.getenv("AI_CACHE_TTL_S", "900"))


def demo_mode() -> bool:
    return os.getenv("DEMO_MODE", "").lower() in ("1", "true", "yes")


def recording() -> bool:
    return os.getenv("DEMO_RECORD", "").lower() in ("1", "true", "yes")


def normalize_text(s: str) -> str:
    s = unicodedata.normalize("NFKC", s or "").lower()
    s = re.sub(r"[^\w\s€]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def make_key(namespace: str, obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, ensure_ascii=False, default=str)
    return f"{namespace}:{hashlib.sha256(raw.encode()).hexdigest()[:24]}"


# ---------------------------------------------------------------- demo file

def _load_demo() -> dict:
    try:
        return json.loads(DEMO_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


_demo: dict | None = None


def _demo_store() -> dict:
    global _demo
    if _demo is None:
        _demo = _load_demo()
    return _demo


def _save_demo() -> None:
    DEMO_FILE.write_text(json.dumps(_demo_store(), ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")


# ---------------------------------------------------------------- API

def get(key: str) -> Any | None:
    if demo_mode() and key in _demo_store():
        log.info("demo cache hit %s", key)
        return _demo_store()[key]["value"]
    with _lock:
        hit = _memory.get(key)
        if hit and time.time() - hit[0] < _ttl():
            return hit[1]
        if hit:
            _memory.pop(key, None)
    return None


def put(key: str, value: Any, *, label: str = "") -> None:
    with _lock:
        _memory[key] = (time.time(), value)
    if recording():
        _demo_store()[key] = {"label": label, "value": value}
        _save_demo()


def clear_memory() -> None:
    with _lock:
        _memory.clear()


def chat_key(req, live_flight: dict | None = None) -> str:
    """Context that changes the answer — and nothing else (no timestamps, no PNR).
    live_flight: current status from Backend, so switching the demo flight to "cancelled"
    changes the key even if the app sent a stale flight object."""
    f = live_flight or (req.flight.model_dump() if req.flight else {})
    t = req.ticket.model_dump(by_alias=True) if req.ticket else {}
    return make_key("chat", {
        "q": normalize_text(req.message),
        "lang": req.lang,
        # no times here: Backend's mock moves departure with the clock; answers that used the
        # flight's times are checked separately (agent: flight_sig)
        "flight": {k: f.get(k) for k in ("flight_iata", "status", "gate", "delay_min")},
        "ticket": {k: t.get(k) for k in ("flight_iata", "from", "to", "date")},
        "loc": req.location_node,
        "airport": (getattr(req, "airport", None) or "").upper(),
        "needs": sorted(n.lower() for n in req.needs),
        "history": [normalize_text(m.content)[:200] for m in req.history[-2:]],
    })

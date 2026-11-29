"""The demo's Budapest clock.

Opening hours make answers time-dependent ("luggage storage is closed right now" at night), so
the demo cache is recorded with a fixed Budapest time and the demo server runs with the same one:
cached answers and live ones then agree, whatever the real time of the pitch.

    DEMO_CLOCK=14:00 python scripts/demo_check.py --record   # writes demo_clock.json
    DEMO_MODE=1 ./run.sh                                    # uses DEMO_CLOCK, else demo_clock.json

Only the clock used for "open now" and the prompt's current time is frozen; flight times keep
the real clock.
"""
from __future__ import annotations

import datetime as real_dt
import json
import logging
import os
from pathlib import Path
from zoneinfo import ZoneInfo

log = logging.getLogger(__name__)

CLOCK_FILE = Path(__file__).parent / "demo_clock.json"


def freeze(hhmm: str) -> None:
    from app.ai import prompts
    from app.services import geo

    hours, minutes = (int(x) for x in hhmm.split(":"))
    today = real_dt.datetime.now(ZoneInfo("Europe/Budapest"))
    frozen = today.replace(hour=hours, minute=minutes, second=0, microsecond=0)

    class FrozenDateTime(real_dt.datetime):
        @classmethod
        def now(cls, tz=None):
            return frozen.astimezone(tz) if tz else frozen.replace(tzinfo=None)

    class FrozenModule:
        datetime = FrozenDateTime
        timezone = real_dt.timezone

    geo.datetime = FrozenDateTime
    prompts.dt = FrozenModule


def recorded_clock() -> str | None:
    try:
        return json.loads(CLOCK_FILE.read_text(encoding="utf-8")).get("clock")
    except (OSError, ValueError):
        return None


def save_recorded_clock(hhmm: str) -> None:
    CLOCK_FILE.write_text(json.dumps({"clock": hhmm}) + "\n", encoding="utf-8")


def apply_for_demo() -> str | None:
    """DEMO_MODE: freeze to DEMO_CLOCK or to the clock the cache was recorded with."""
    clock = os.getenv("DEMO_CLOCK") or recorded_clock()
    if clock:
        freeze(clock)
        log.info("demo clock frozen at %s (Budapest)", clock)
    return clock

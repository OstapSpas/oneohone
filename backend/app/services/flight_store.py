"""Збережені live-дані рейсів: кожен рейс на дату береться з платного API ОДИН раз,
далі віддається з диска (переживає перезапуск бекенду).

Saved live flight data: each flight/date is fetched from a paid API once, then served
from disk. A ``null`` entry means "the API answered, but has no such flight that day" —
also saved, so we do not ask again. To refetch, delete the file (path: FLIGHT_STORE_PATH).
"""
from __future__ import annotations

import json
import logging
import os
import tempfile
import threading
from pathlib import Path

from app import config
from app.models.schemas import FlightStatus

log = logging.getLogger("flight_store")

_LOCK = threading.Lock()
_DATA: dict[str, dict | None] = {}
_LOADED_FROM: Path | None = None


def _key(flight_iata: str, day: str) -> str:
    return f"{flight_iata.upper().strip()}|{day}"


def _path() -> Path:
    return Path(config.FLIGHT_STORE_PATH)


def _load() -> None:
    """(Пере)читати файл, якщо ще не читали або шлях змінився (тести)."""
    global _DATA, _LOADED_FROM
    path = _path()
    if _LOADED_FROM == path:
        return
    _LOADED_FROM = path
    try:
        _DATA = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        _DATA = {}
    except (OSError, ValueError) as exc:
        log.warning("Flight store %s unreadable (%s) — starting empty", path, exc)
        _DATA = {}


def _write() -> None:
    path = _path()
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".flights-", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(_DATA, fh, ensure_ascii=False, indent=1, sort_keys=True)
    os.replace(tmp, path)


def lookup(flight_iata: str, day: str) -> tuple[bool, FlightStatus | None]:
    """(чи є запис, статус або None). Запис None = API підтвердив, що рейсу цього дня немає."""
    with _LOCK:
        _load()
        key = _key(flight_iata, day)
        if key not in _DATA:
            return False, None
        raw = _DATA[key]
    return True, (FlightStatus(**raw) if raw else None)


def save(flight_iata: str, by_day: dict[str, FlightStatus | None]) -> None:
    """Зберегти результати однієї відповіді API: {дата: статус або None}."""
    if not by_day:
        return
    with _LOCK:
        _load()
        for day, status in by_day.items():
            _DATA[_key(flight_iata, day)] = status.model_dump() if status else None
        try:
            _write()
        except OSError as exc:
            log.warning("Flight store %s not saved: %s", _path(), exc)

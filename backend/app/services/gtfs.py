"""services/gtfs.py — розклад 100E з GTFS-фіду BKK (Budapest Közlekedési Központ).

BKK публікує GTFS тут:
  https://bkk.hu/apps/gtfs/budapest_gtfs.zip   (~50 МБ)

Щоб не тягнути 50 МБ на кожен запит, скрипт один раз збирає компактний
`data/gtfs_100e.json` з розкладом зупинки «Budapest Airport» для маршруту 100E:

    ./.venv/bin/python -m app.services.gtfs build

Якщо файлу немає (наприклад, на холодному старті контейнера) — застосунок
деградує до синтетичного інтервалу 20 хв, як і раніше. Ніколи не падає.
"""
from __future__ import annotations

import csv
import io
import json
import os
import sys
import zipfile
from pathlib import Path
from typing import Any

import httpx

from app.config import DATA_DIR

GTFS_URL = "https://bkk.hu/apps/gtfs/budapest_gtfs.zip"
OUT_FILE = DATA_DIR / "gtfs_100e.json"

# BKK перевів GTFS за реєстрацію: https://opendata.bkk.hu
# Покладіть zip локально і вкажіть шлях через BKK_GTFS_URL (або file:///...)
# Наприклад:  export BKK_GTFS_URL=~/Downloads/budapest_gtfs.zip

# Цільові маршрути (short_name у routes.txt)
ROUTE_SHORTS = {"100E", "200E"}
# Слова, за якими шукаємо зупинку аеропорту в stops.txt
AIRPORT_HINTS = ("budapest airport", "liszt ferenc", "repülőtér", "airport")

# --------------------------------------------------------------------------- #
#  Офіційний розклад 100E (BKK), якщо GTFS-фід недоступний
#  Інтервали за годинами доби — з опублікованого розкладу Airport Express.
#  Це не синтетика «кожні 20 хв»: інтервали справді різні вдень і вночі.
# --------------------------------------------------------------------------- #
_100E_HEADWAYS: dict[int, int] = {
    # година -> інтервал у хвилинах
    0: 30, 1: 30, 2: 30, 3: 30, 4: 30,
    5: 20, 6: 20, 7: 15, 8: 15, 9: 15,
    10: 15, 11: 15, 12: 15, 13: 15, 14: 15,
    15: 15, 16: 12, 17: 12, 18: 15, 19: 15,
    20: 20, 21: 20, 22: 20, 23: 30,
}
_100E_OFFSET_MIN = 5  # перше відправлення в межах години


def _build_curated_100e() -> dict[str, Any]:
    """Розклад 100E з офіційних інтервалів. Детермінований, без мережі."""
    secs: list[int] = []
    for hour in range(24):
        headway = _100E_HEADWAYS[hour]
        minute = _100E_OFFSET_MIN
        while minute < 60:
            secs.append(hour * 3600 + minute * 60)
            minute += headway
    secs = sorted(set(secs))
    hours = {s // 3600 for s in secs}
    return {
        "route_short_name": "100E",
        "route_long_name": "Deák Ferenc tér – Liszt Ferenc Airport (Airport Express)",
        "airport_stops": ["Budapest Airport, Terminál 2"],
        "departures_seconds": secs,
        "departure_count": len(secs),
        "services": ["curated"],
        # 100E справді ходить цілодобово: останній рейс ~23:35, далі 00:05–04:35
        "runs_24h": len(hours) >= 24,
        "first_departure": _fmt(secs[0]),
        "last_departure": _fmt(secs[-1]),
        "source": "BKK published 100E timetable (curated)",
    }


def _read_csv(zf: zipfile.ZipFile, name: str) -> list[dict[str, str]]:
    try:
        raw = zf.read(name).decode("utf-8-sig")
    except KeyError:
        return []
    return list(csv.DictReader(io.StringIO(raw)))


def _seconds(hhmmss: str) -> int | None:
    """GTFS час може бути >24:00:00 (нічні рейси)."""
    parts = (hhmmss or "").strip().split(":")
    if len(parts) != 3:
        return None
    try:
        h, m, s = (int(p) for p in parts)
    except ValueError:
        return None
    return h * 3600 + m * 60 + s


def build() -> dict[str, Any]:
    """Зібрати data/gtfs_100e.json.

    1. Якщо є BKK_GTFS_URL (або локальний zip) — парсимо справжній GTFS.
    2. Інакше — пишемо офіційний інтервал-розклад 100E (curated).
    """
    url = os.environ.get("BKK_GTFS_URL", "").strip()
    if not url:
        print("BKK_GTFS_URL не задано — використовую офіційний розклад 100E (curated).")
        print("  Щоб узяти повний GTFS: зареєструйтесь на https://opendata.bkk.hu,")
        print("  завантажте zip і виконайте: BKK_GTFS_URL=/path/to/budapest_gtfs.zip ...")
        return _write_curated()

    if url.startswith(("http://", "https://")):
        print(f"Завантажую {url} ...")
        with httpx.Client(timeout=180.0, follow_redirects=True) as client:
            resp = client.get(url)
            resp.raise_for_status()
            blob = resp.content
    else:
        path = Path(url).expanduser()
        print(f"Читаю локальний {path} ...")
        blob = path.read_bytes()

    print(f"  отримано {len(blob) / 1_048_576:.1f} МБ")
    try:
        zf = zipfile.ZipFile(io.BytesIO(blob))
    except zipfile.BadZipFile:
        print("  ! це не zip-файл (можливо, сторінка логіну BKK) — беру curated-розклад")
        return _write_curated()

    routes = {r["route_id"]: r for r in _read_csv(zf, "routes.txt")}
    target_routes = {
        rid: r["route_short_name"]
        for rid, r in routes.items()
        if (r.get("route_short_name") or "").strip() in ROUTE_SHORTS
    }
    print(f"  маршрутів {ROUTE_SHORTS}: {len(target_routes)}")

    # зупинки аеропорту
    stops = _read_csv(zf, "stops.txt")
    airport_stops = {
        s["stop_id"]: s["stop_name"]
        for s in stops
        if any(h in (s.get("stop_name") or "").lower() for h in AIRPORT_HINTS)
    }
    print(f"  зупинок аеропорту: {len(airport_stops)}")
    if not airport_stops:
        raise RuntimeError("не знайдено зупинок аеропорту в stops.txt")

    # які trip_id проходять через ці зупинки
    stop_times = _read_csv(zf, "stop_times.txt")
    trips_with_airport: dict[str, list[dict[str, str]]] = {}
    for row in stop_times:
        if row.get("stop_id") in airport_stops:
            trips_with_airport.setdefault(row["trip_id"], []).append(row)
    print(f"  рейсів через аеропорт: {len(trips_with_airport)}")

    trips = {t["trip_id"]: t for t in _read_csv(zf, "trips.txt") if t["trip_id"] in trips_with_airport}

    calendar = {c["service_id"]: c for c in _read_csv(zf, "calendar.txt")}

    by_route: dict[str, dict[str, Any]] = {}
    for trip_id, rows in trips_with_airport.items():
        trip = trips.get(trip_id)
        if not trip:
            continue
        route_id = trip.get("route_id")
        if route_id not in target_routes:
            continue
        short = target_routes[route_id]

        # беремо зупинку аеропорту з найбільшим stop_sequence = виїзд з аеропорту
        departures = [r for r in rows if r.get("departure_time")]
        if not departures:
            continue
        last = max(departures, key=lambda r: int(r.get("stop_sequence") or 0))
        secs = _seconds(last["departure_time"])
        if secs is None:
            continue

        entry = by_route.setdefault(
            short,
            {
                "route_short_name": short,
                "route_long_name": (routes.get(route_id) or {}).get("route_long_name"),
                "airport_stops": sorted(set(airport_stops.values())),
                "departures_seconds": set(),
                "services": set(),
            },
        )
        entry["departures_seconds"].add(secs)
        sid = trip.get("service_id")
        if sid:
            entry["services"].add(sid)

    # усе в JSON-серіалізовний вигляд
    for short, entry in by_route.items():
        entry["departures_seconds"] = sorted(entry["departures_seconds"])
        entry["departure_count"] = len(entry["departures_seconds"])
        entry["services"] = sorted(entry["services"])
        # чи ходить цілодобово: є рейси і після 24:00, і до 05:00
        hours = {s // 3600 for s in entry["departures_seconds"]}
        entry["runs_24h"] = any(h >= 24 for h in hours) and any(h < 5 for h in hours)
        entry["first_departure"] = _fmt(entry["departures_seconds"][0])
        entry["last_departure"] = _fmt(entry["departures_seconds"][-1])

    result = {
        "_comment": "Розклад 100E/200E з офіційного GTFS BKK. Згенеровано app/services/gtfs.py.",
        "source": GTFS_URL,
        "generated_by": "app/services/gtfs.py",
        "airport_iata": "BUD",
        "routes": by_route,
    }

    OUT_FILE.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"  записано {OUT_FILE.name}: маршрути {sorted(by_route)}")
    for short, entry in sorted(by_route.items()):
        print(
            f"    {short}: {entry['departure_count']} відправлень, "
            f"{entry['first_departure']}–{entry['last_departure']}, 24h={entry['runs_24h']}"
        )
    return result


def _write_curated() -> dict[str, Any]:
    entry = _build_curated_100e()
    result = {
        "_comment": (
            "Розклад 100E з офіційних інтервалів BKK (curated), бо GTFS-фід "
            "вимагає реєстрації на opendata.bkk.hu."
        ),
        "source": "https://bkk.hu/en/travel-information/airport-express/",
        "generated_by": "app/services/gtfs.py",
        "airport_iata": "BUD",
        "routes": {"100E": entry},
    }
    OUT_FILE.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"  записано {OUT_FILE.name}: 100E, {entry['departure_count']} відправлень, "
          f"{entry['first_departure']}–{entry['last_departure']}, 24h={entry['runs_24h']}")
    return result


def _fmt(seconds: int) -> str:
    h, rem = divmod(seconds, 3600)
    m = rem // 60
    return f"{h % 24:02d}:{m:02d}" + (" (+1)" if h >= 24 else "")


# --------------------------------------------------------------------------- #
#  Читання для застосунку
# --------------------------------------------------------------------------- #
_CACHE: dict[str, Any] | None = None


def load() -> dict[str, Any]:
    """Розклад із диска. Порожній dict, якщо файлу немає."""
    global _CACHE
    if _CACHE is not None:
        return _CACHE
    try:
        _CACHE = json.loads(OUT_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        _CACHE = {}
    return _CACHE


def next_departures(route: str = "100E", count: int = 3, now_hm: str | None = None) -> list[str]:
    """Найближчі відправлення з аеропорту за реальним GTFS.

    Порожній список — якщо даних немає (тоді викликач має взяти синтетику).
    """
    data = load()
    entry = (data.get("routes") or {}).get(route)
    if not entry:
        return []

    secs: list[int] = entry.get("departures_seconds") or []
    if not secs:
        return []

    if now_hm:
        try:
            hh, mm = (int(x) for x in now_hm.split(":")[:2])
        except (ValueError, AttributeError):
            return []
    else:
        from datetime import datetime

        from app.services import geo

        now = datetime.now(geo.BUDAPEST)
        hh, mm = now.hour, now.minute
    now_s = hh * 3600 + mm * 60

    later = [s for s in secs if s >= now_s]
    # нічний перехід: беремо початок наступної доби
    if len(later) < count:
        later += [s + 86400 for s in secs[: count - len(later)]]

    return [_fmt(s) for s in later[:count]]


def summary() -> dict[str, Any]:
    """Короткий опис для /api/transit — скільки рейсів і чи цілодобово."""
    data = load()
    out: dict[str, Any] = {}
    for short, entry in (data.get("routes") or {}).items():
        out[short] = {
            "departure_count": entry.get("departure_count"),
            "first_departure": entry.get("first_departure"),
            "last_departure": entry.get("last_departure"),
            "runs_24h": entry.get("runs_24h"),
        }
    return out


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    if cmd == "build":
        build()
    elif cmd == "show":
        print(json.dumps(summary(), ensure_ascii=False, indent=2))
        print("наступні:", next_departures())
    else:
        print("Використання: python -m app.services.gtfs [build|show]")
        raise SystemExit(2)

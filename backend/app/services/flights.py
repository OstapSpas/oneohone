"""Сервіс статусу рейсів: мок-режим (за замовчуванням), live-клієнт AeroDataBox,
кеш із TTL і перемикач стану для live demo.

Гарантія для сцени: сервіс НІКОЛИ не кидає виняток — при будь-якій проблемі
зовнішнього API віддає мок або останній кеш.
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timedelta
from functools import lru_cache

import httpx

from app import config
from app.models.schemas import DemoFlightRequest, FlightStatus
from app.services import flight_store
from app.services.data import is_schengen_airport
from app.services.geo import BUDAPEST, airport_distance_km, iso, now_iso

log = logging.getLogger("flights")

_CACHE: dict[tuple[str, str, str, str], tuple[datetime, FlightStatus]] = {}
_DEMO_OVERRIDES: dict[str, DemoFlightRequest] = {}
_LOCK = asyncio.Lock()

# Маршрут рейсу (звідки, куди). Номер рейсу на дату має один маршрут, тож маршрут,
# прочитаний із квитка, запам'ятовуємо і віддаємо всім (AI, rights, push), а не вигадуємо.
# W62269 — задокументований демо-рейс (tools/gen_demo_ticket.py: BUD -> LTN).
# Flight route learned from parsed tickets, so the mock never invents a destination.
_ROUTES: dict[str, tuple[str, str]] = {"W62269": ("BUD", "LTN")}


def _norm_iata(code: str | None) -> str | None:
    code = (code or "").upper().strip()
    return code or None


def remember_route(flight_iata: str, origin: str | None, dest: str | None) -> None:
    """Запам'ятати маршрут рейсу з квитка (викликає /api/ticket/parse)."""
    flight_iata = (flight_iata or "").upper().strip()
    origin, dest = _norm_iata(origin), _norm_iata(dest)
    if not flight_iata or not origin or not dest:
        return
    if _ROUTES.get(flight_iata) != (origin, dest):
        _ROUTES[flight_iata] = (origin, dest)
        # старі записи кешу могли містити інший (вигаданий) маршрут
        for key in list(_CACHE):
            if key[0] == flight_iata:
                _CACHE.pop(key, None)


def route_for(flight_iata: str, origin: str | None = None,
              dest: str | None = None) -> tuple[str | None, str | None]:
    """Маршрут: явно передані from/to -> запам'ятований з квитка -> невідомо."""
    origin, dest = _norm_iata(origin), _norm_iata(dest)
    known = _ROUTES.get((flight_iata or "").upper().strip())
    if known:
        origin = origin or known[0]
        dest = dest or known[1]
    return origin, dest

# Гейти, які реально є у схемі терміналу (data/places.json → node_id).
# Gates that exist in the terminal graph. Pier A = Schengen, Pier B = non-Schengen
# (passport control), so a mock flight gets a gate on the pier of its destination.
_MOCK_GATES_SCHENGEN = ["A1", "A2", "A3", "A4"]
# Посадка починається за 40 хв до вильоту (так само в дизайні застосунку: 15:40 / 16:20).
BOARDING_BEFORE_DEP_MIN = 40
_MOCK_GATES_NON_SCHENGEN = ["B2", "B3", "B4"]


def _block_minutes(distance_km: float | None) -> int | None:
    """Орієнтовний час у дорозі для моку: ~30 хв на руління/набір + 780 км/год."""
    if not distance_km:
        return None
    return int(round((30 + distance_km / 780 * 60) / 5) * 5)


def _plus(moment: str | None, minutes: int | None) -> str | None:
    if not moment or minutes is None:
        return None
    try:
        return iso(datetime.fromisoformat(moment) + timedelta(minutes=minutes))
    except ValueError:
        return None


def _local_time(raw: str | None) -> str | None:
    """'2026-11-28 06:30+01:00' -> ISO; None, якщо поля немає або воно криве."""
    if not raw:
        return None
    try:
        return iso(datetime.fromisoformat(raw))
    except ValueError:
        return None


# --------------------------------------------------------------------------- #
#  Тестові рейси (заглушки): з data/test_flights.json, ніколи не йдуть в API
# --------------------------------------------------------------------------- #
@lru_cache(maxsize=1)
def _stub_flights() -> dict[str, dict]:
    try:
        raw = json.loads((config.DATA_DIR / "test_flights.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        log.warning("test_flights.json not loaded: %s", exc)
        return {}
    return {code.upper(): data for code, data in (raw.get("flights") or {}).items()}


# Відносні тестові рейси («вчора», «через 2 год») рахуються від старту бекенду: так час
# стабільний протягом запуску (зворотний відлік іде), а «вчорашній» завжди вчорашній.
_STUB_ANCHOR = datetime.now(BUDAPEST).replace(second=0, microsecond=0)
_STUB_ANCHOR = _STUB_ANCHOR - timedelta(minutes=_STUB_ANCHOR.minute % 5)


def _relative_stub(data: dict) -> dict:
    """{"departs_in_min": -1440, "delay_min": 120, "status": ...} -> поля FlightStatus."""
    status = data.get("status", "scheduled")
    sched = _STUB_ANCHOR + timedelta(minutes=int(data["departs_in_min"]))
    delay = int(data.get("delay_min") or 0)
    estimated = sched + timedelta(minutes=delay)
    distance = airport_distance_km(data.get("origin") or "", data.get("destination") or "")
    block = _block_minutes(distance)
    arrival = sched + timedelta(minutes=block) if block else None
    cancelled = status == "cancelled"
    fields = {k: data.get(k) for k in ("flight_iata", "gate", "terminal", "origin", "destination", "schengen")}
    return {
        **fields,
        "status": status,
        "scheduled_dep": iso(sched),
        "estimated_dep": None if cancelled else iso(estimated),
        "actual_dep": iso(estimated) if status == "departed" else None,
        "scheduled_arr": iso(arrival) if arrival else None,
        "estimated_arr": None if cancelled or not arrival else iso(arrival + timedelta(minutes=delay)),
        "delay_min": None if cancelled else delay,
        "boarding_start": None if cancelled else iso(estimated - timedelta(minutes=BOARDING_BEFORE_DEP_MIN)),
        "gate": None if cancelled else data.get("gate"),
    }


def stub_flight(flight_iata: str) -> FlightStatus | None:
    """Тестовий рейс (WR2345, WR1001…WR1005) або None. Безкоштовно: без запитів до API."""
    data = _stub_flights().get((flight_iata or "").upper().strip())
    if not data:
        return None
    fields = _relative_stub(data) if "departs_in_min" in data else {
        k: v for k, v in data.items() if not k.startswith("_")}
    return FlightStatus(**{
        **fields,
        "distance_km": airport_distance_km(data.get("origin") or "", data.get("destination") or ""),
        "source": "test",
        "updated_at": now_iso(),
    })


# --------------------------------------------------------------------------- #
#  Мок
# --------------------------------------------------------------------------- #
def _mock_base(flight_iata: str, dep_date: str | None = None,
               origin: str | None = None, dest: str | None = None) -> FlightStatus:
    """Правдоподібний стартовий мок. Детермінований, щоб демо було стабільним.

    Маршрут береться з квитка (``origin``/``dest`` або запам'ятований). Якщо його
    не знаємо (рейс введено лише номером) — пункт призначення лишається порожнім,
    а не вигадується: інакше квиток A->B показувався б як A->C.
    """
    flight_iata = flight_iata.upper().strip()
    frm, to = route_for(flight_iata, origin, dest)
    frm = frm or "BUD"

    if dep_date:
        try:
            day = datetime.fromisoformat(dep_date)
        except ValueError:
            day = datetime.now(BUDAPEST)
    else:
        day = datetime.now(BUDAPEST).replace(minute=0, second=0, microsecond=0)

    # isoformat() може дати naive-дату (``2026-11-28``) — прив'язуємо до Будапешта,
    # щоб арифметика з ``now()`` не падала на порівнянні naive/aware.
    if day.tzinfo is None:
        day = day.replace(tzinfo=BUDAPEST)

    # Депо-час: 15:40 для стабільної демо-картинки. Якщо демо запускають
    # увечері, цей слот уже минув би — тоді зсуваємо виліт на найближчі
    # 2 год 10 хв уперед, щоб зворотний відлік виглядав правдоподібно.
    # Для минулих дат нічого не зсуваємо: там рейс справді вже відлетів.
    dep = day.replace(hour=15, minute=40)
    today = datetime.now(BUDAPEST)
    if dep.date() == today.date():
        horizon = today + timedelta(hours=2, minutes=10)
        if dep < horizon:
            dep = horizon.replace(minute=(horizon.minute // 5) * 5, second=0, microsecond=0)
    boarding = dep - timedelta(minutes=BOARDING_BEFORE_DEP_MIN)
    distance = airport_distance_km(frm, to) if to else None
    block = _block_minutes(distance)
    arrival = iso(dep + timedelta(minutes=block)) if block else None
    schengen = is_schengen_airport(to) if to else None
    if schengen is None:
        # куди летить — невідомо, отже й пірс (A/B) невідомий: гейт не вигадуємо
        gate, terminal = None, "2"
    else:
        gates = _MOCK_GATES_SCHENGEN if schengen else _MOCK_GATES_NON_SCHENGEN
        gate = gates[sum(ord(c) for c in flight_iata) % len(gates)]
        terminal = "2A" if schengen else "2B"

    # Виліт у минулому (квиток на минулу дату) — рейс уже полетів.
    # A departure in the past (ticket for an earlier date) means the flight has left.
    status = "departed" if dep <= today else "scheduled"

    return FlightStatus(
        flight_iata=flight_iata,
        status=status,
        scheduled_dep=iso(dep),
        estimated_dep=iso(dep),
        actual_dep=iso(dep) if status == "departed" else None,
        scheduled_arr=arrival,
        estimated_arr=arrival,
        delay_min=0,
        # Гейт мусить існувати в графі терміналу (A1–A4, B2–B4), інакше
        # «До гейта» не зможе прокласти маршрут.
        gate=gate,
        terminal=terminal,
        boarding_start=iso(boarding),
        distance_km=distance,
        source="mock",
        origin=frm,
        destination=to,
        schengen=schengen,
        updated_at=now_iso(),
    )


def _apply_override(base: FlightStatus, ov: DemoFlightRequest) -> FlightStatus:
    """Застосувати демо-перемикання до базового статусу."""
    data = base.model_dump()
    data["status"] = ov.status
    if ov.delay_min is not None:
        data["delay_min"] = ov.delay_min
    if ov.gate is not None:
        data["gate"] = ov.gate
    if ov.terminal is not None:
        data["terminal"] = ov.terminal
    if ov.scheduled_dep is not None:
        # виліт перенесли (демо «перемотати час») — приліт зсуваємо на стільки ж
        try:
            shift = datetime.fromisoformat(ov.scheduled_dep) - datetime.fromisoformat(data["scheduled_dep"])
            data["scheduled_arr"] = _plus(data.get("scheduled_arr"), round(shift.total_seconds() / 60))
        except (ValueError, TypeError):
            pass
        data["scheduled_dep"] = ov.scheduled_dep

    # перерахувати estimated_dep / boarding_start / прильот з урахуванням затримки
    if data.get("status") == "cancelled":
        data["boarding_start"] = None
        data["estimated_dep"] = None
        data["estimated_arr"] = None
        data["actual_dep"] = None
    else:
        delay = data.get("delay_min") or 0
        sched = data.get("scheduled_dep")
        if sched:
            try:
                dep = datetime.fromisoformat(sched) + timedelta(minutes=delay)
                data["estimated_dep"] = iso(dep)
                data["boarding_start"] = iso(dep - timedelta(minutes=BOARDING_BEFORE_DEP_MIN))
            except ValueError:
                pass
        data["estimated_arr"] = _plus(data.get("scheduled_arr"), delay) or data.get("estimated_arr")
        data["actual_dep"] = data.get("estimated_dep") if data.get("status") == "departed" else None
    data["source"] = "mock"
    data["updated_at"] = now_iso()
    return FlightStatus(**data)


# --------------------------------------------------------------------------- #
#  Live (AeroDataBox via RapidAPI) — основний
# --------------------------------------------------------------------------- #
_AERODATABOX_URL = "https://aerodatabox.p.rapidapi.com/flights/number/{flight}"

_STATUS_MAP = {
    "scheduled": "scheduled",
    "boarding": "boarding",
    "delayed": "delayed",
    "canceled": "cancelled",
    "cancelled": "cancelled",
    "departed": "departed",
    "enroute": "departed",
    "checkin": "scheduled",
    "gateclosed": "boarding",
    "expected": "scheduled",
    "arrived": "departed",
    "approaching": "departed",
    "landed": "departed",
    "canceleduncertain": "cancelled",
    "active": "departed",
    "diverted": "delayed",
    "unknown": "scheduled",
}


def _parse_aerodatabox(item: dict, flight_iata: str) -> FlightStatus | None:
    dep = item.get("departure", {}) or {}
    sched_raw = (dep.get("scheduledTime") or {}).get("local") or ""
    if not sched_raw:
        return None
    try:
        sched = datetime.fromisoformat(sched_raw)
    except ValueError:
        return None

    # статус рейсу AeroDataBox віддає на верхньому рівні ("Arrived", "Boarding"…)
    status_raw = str(item.get("status") or dep.get("status") or "scheduled").strip().lower()
    status = _STATUS_MAP.get(status_raw, "scheduled")

    gate = dep.get("gate") or None
    terminal = dep.get("terminal") or None

    # поля delay немає — затримка = revisedTime - scheduledTime
    revised = None
    est_raw = (dep.get("revisedTime") or {}).get("local")
    if est_raw:
        try:
            revised = datetime.fromisoformat(est_raw)
        except ValueError:
            revised = None
    delay = dep.get("delay")
    if delay is None:
        delay = max(0, round((revised - sched).total_seconds() / 60)) if revised else 0
    estimated = iso(revised) if revised else iso(sched + timedelta(minutes=int(delay or 0)))

    boarding = iso(datetime.fromisoformat(estimated) - timedelta(minutes=BOARDING_BEFORE_DEP_MIN))

    frm = (dep.get("airport") or {}).get("iata") or "BUD"
    arr = item.get("arrival") or {}
    to = (arr.get("airport") or {}).get("iata") or ""
    scheduled_arr = _local_time((arr.get("scheduledTime") or {}).get("local"))
    estimated_arr = _local_time((arr.get("revisedTime") or arr.get("predictedTime") or {}).get("local")) or scheduled_arr
    actual_dep = _local_time((dep.get("runwayTime") or {}).get("local"))
    if actual_dep is None and status == "departed":
        actual_dep = estimated

    return FlightStatus(
        flight_iata=(item.get("number") or flight_iata).replace(" ", ""),
        status=status,
        scheduled_dep=iso(sched),
        estimated_dep=estimated,
        delay_min=int(delay or 0),
        gate=gate,
        terminal=terminal,
        boarding_start=boarding,
        actual_dep=actual_dep,
        scheduled_arr=scheduled_arr,
        estimated_arr=estimated_arr,
        distance_km=airport_distance_km(frm, to),
        source="AeroDataBox",
        airline_name=(item.get("airline") or {}).get("name") or None,
        origin=frm or None,
        destination=to or None,
        schengen=is_schengen_airport(to) if to else None,
        updated_at=now_iso(),
    )


async def _fetch_live(flight_iata: str, dep_date: str | None) -> list[FlightStatus] | None:
    """Запит до AeroDataBox: усі рейси з відповіді (можуть бути різні дати).

    None — ключа немає або запит не вдався; [] — API відповів, але рейсів немає.
    """
    if not config.AERODATABOX_KEY:
        return None

    url = _AERODATABOX_URL.format(flight=flight_iata)
    if dep_date:
        url += f"/{dep_date}"
    params = {"withAircraftImage": "false", "withLocation": "false"}
    headers = {
        "X-RapidAPI-Key": config.AERODATABOX_KEY,
        "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com",
    }

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, params=params, headers=headers)
            if resp.status_code == 204:
                return []
            if resp.status_code != 200:
                log.warning("AeroDataBox %s -> HTTP %s", flight_iata, resp.status_code)
                return None
            payload = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        log.warning("AeroDataBox %s error: %s", flight_iata, exc)
        return None

    if not isinstance(payload, list):
        return []
    return [st for st in (_parse_aerodatabox(item, flight_iata) for item in payload) if st]


# --------------------------------------------------------------------------- #
#  Live — запасний провайдер AviationStack (free-тариф лише HTTP, тільки бекенд)
# --------------------------------------------------------------------------- #
_AVIATIONSTACK_URL = "http://api.aviationstack.com/v1/flights"


def _parse_aviationstack(row: dict, flight_iata: str) -> FlightStatus | None:
    dep = row.get("departure") or {}
    sched_raw = dep.get("scheduled") or ""
    if not sched_raw:
        return None
    frm = dep.get("iata") or "BUD"
    to = (row.get("arrival") or {}).get("iata") or ""

    # AviationStack віддає місцевий час аеропорту з суфіксом +00:00 — для BUD
    # прив'язуємо його до Будапешта, інакше «вже вилетів» рахувався б зі зсувом.
    def _local(raw: str) -> datetime:
        moment = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if frm == "BUD":
            moment = moment.replace(tzinfo=BUDAPEST)
        return moment

    try:
        sched = _local(sched_raw)
    except ValueError:
        return None

    delay = dep.get("delay")
    if delay is None:
        delay = 0

    status_raw = str(row.get("flight_status") or "scheduled").strip().lower()
    status = _STATUS_MAP.get(status_raw, "scheduled")

    est_raw = dep.get("estimated") or dep.get("actual")
    estimated = iso(sched + timedelta(minutes=int(delay or 0)))
    if est_raw:
        try:
            estimated = iso(_local(est_raw))
        except ValueError:
            pass

    arr = row.get("arrival") or {}
    scheduled_arr = estimated_arr = actual_dep = None
    try:
        # прильот — місцевий час аеропорту прибуття; його пояс невідомий, лишаємо як є
        scheduled_arr = iso(datetime.fromisoformat(arr["scheduled"].replace("Z", "+00:00"))) if arr.get("scheduled") else None
        est_arr_raw = arr.get("estimated") or arr.get("actual")
        estimated_arr = iso(datetime.fromisoformat(est_arr_raw.replace("Z", "+00:00"))) if est_arr_raw else scheduled_arr
        actual_dep = iso(_local(dep["actual"])) if dep.get("actual") else None
    except ValueError:
        pass

    return FlightStatus(
        flight_iata=(row.get("flight") or {}).get("iata") or flight_iata,
        status=status,
        scheduled_dep=iso(sched),
        estimated_dep=estimated,
        delay_min=int(delay or 0),
        gate=dep.get("gate") or None,
        terminal=dep.get("terminal") or None,
        boarding_start=iso(datetime.fromisoformat(estimated) - timedelta(minutes=BOARDING_BEFORE_DEP_MIN)),
        actual_dep=actual_dep,
        scheduled_arr=scheduled_arr,
        estimated_arr=estimated_arr,
        distance_km=airport_distance_km(frm, to),
        source="AviationStack",
        airline_name=(row.get("airline") or {}).get("name") or None,
        origin=frm or None,
        destination=to or None,
        schengen=is_schengen_airport(to) if to else None,
        updated_at=now_iso(),
    )


async def _fetch_aviationstack(flight_iata: str, dep_date: str | None) -> list[FlightStatus] | None:
    """Резервне джерело: усі рейси з відповіді (кілька останніх дат).

    Безкоштовний тариф не дозволяє flight_date (403 function_access_restricted), тож
    дату не передаємо — потрібну вибирає get_flight, а решту дат зберігає на потім.
    None — ключа немає або запит не вдався; [] — API відповів, але рейсів немає.
    """
    if not config.AVIATIONSTACK_KEY:
        return None

    carrier = flight_iata[:2]
    number = flight_iata[2:]
    if not carrier or not number:
        return None

    params = {
        "access_key": config.AVIATIONSTACK_KEY,
        "airline_iata": carrier,
        "flight_number": number,
        "limit": 10,
    }

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(_AVIATIONSTACK_URL, params=params)
            if resp.status_code != 200:
                log.warning("AviationStack %s -> HTTP %s", flight_iata, resp.status_code)
                return None
            payload = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        log.warning("AviationStack %s error: %s", flight_iata, exc)
        return None

    rows = (payload or {}).get("data") or []
    return [st for st in (_parse_aviationstack(row, flight_iata) for row in rows) if st]


# --------------------------------------------------------------------------- #
#  Live: один запит до API на рейс+дату, далі — збережені дані
# --------------------------------------------------------------------------- #
_PROVIDERS = ("_fetch_live", "_fetch_aviationstack")
_PROVIDER_RETRY_AFTER = timedelta(minutes=30)
_PROVIDER_DOWN_UNTIL: dict[str, datetime] = {}
_FETCH_LOCK = asyncio.Lock()


class FlightProviderUnavailable(RuntimeError):
    pass


class FlightNotFound(LookupError):
    pass


async def _live_flight(flight_iata: str, dep_date: str | None) -> FlightStatus | None:
    """Статус із збережених даних; до API — лише якщо цього рейсу на цю дату ще не питали.

    Одна відповідь API містить кілька дат — зберігаємо всі. «Рейсу немає» теж
    зберігаємо. Провайдер, що впав (403/429/мережа), не смикаємо 30 хв.
    """
    day = dep_date or datetime.now(BUDAPEST).date().isoformat()
    found, saved = flight_store.lookup(flight_iata, day)
    if found:
        return saved

    async with _FETCH_LOCK:  # паралельні запити не мають кожен окремо йти в API
        found, saved = flight_store.lookup(flight_iata, day)
        if found:
            return saved

        answered = False
        for name in _PROVIDERS:
            down_until = _PROVIDER_DOWN_UNTIL.get(name)
            if down_until and datetime.now() < down_until:
                continue
            try:
                rows = await globals()[name](flight_iata, dep_date)
            except Exception:  # noqa: BLE001 — try the next provider
                log.exception("%s %s: unexpected response", name, flight_iata)
                rows = None
            if rows is None:
                _PROVIDER_DOWN_UNTIL[name] = datetime.now() + _PROVIDER_RETRY_AFTER
                continue

            answered = True
            by_day: dict[str, FlightStatus | None] = {}
            for status in rows:
                by_day.setdefault(status.scheduled_dep[:10], status)
            pick = by_day.get(day)
            if pick is None and dep_date is None and rows:
                pick = rows[0]  # без дати — найближчий рейс, який дав API
            if pick is not None:
                by_day[day] = pick
                flight_store.save(flight_iata, by_day)
                return pick
            flight_store.save(flight_iata, by_day)

        if answered:
            flight_store.save(flight_iata, {day: None})
            return None
        raise FlightProviderUnavailable("Live flight providers are unavailable.")


# --------------------------------------------------------------------------- #
#  Публічний API
# --------------------------------------------------------------------------- #
async def get_flight(flight_iata: str, dep_date: str | None = None,
                     origin: str | None = None, dest: str | None = None) -> FlightStatus:
    """Look up a named test scenario or a flight from the configured provider.

    ``origin``/``dest`` — маршрут із квитка (необов'язково): мок використовує його
    замість вигаданого. Live-провайдер має власний маршрут і має пріоритет.
    """
    flight_iata = (flight_iata or "").upper().strip() or "W62269"
    origin, dest = route_for(flight_iata, origin, dest)
    key = (flight_iata, dep_date or "", origin or "", dest or "")

    async with _LOCK:
        cached = _CACHE.get(key)
        if cached and (datetime.now() - cached[0]).total_seconds() < config.CACHE_TTL_SECONDS:
            return cached[1]

    result = stub_flight(flight_iata)
    if result is None and config.FLIGHT_MODE == "live":
        if not (config.AERODATABOX_KEY or config.AVIATIONSTACK_KEY):
            raise FlightProviderUnavailable("Live flight data is not configured. Set AERODATABOX_KEY or AVIATIONSTACK_KEY.")
        try:
            result = await _live_flight(flight_iata, dep_date)
        except FlightProviderUnavailable:
            raise
        except Exception as exc:
            log.exception("live flight %s failed", flight_iata)
            raise FlightProviderUnavailable("Live flight data is temporarily unavailable.") from exc
        if result is None:
            raise FlightNotFound("Flight not found in the live flight data.")
    elif result is None:
        result = _mock_base(flight_iata, dep_date, origin, dest)
    override = _DEMO_OVERRIDES.get(flight_iata)
    if override and (result.source == "test" or config.FLIGHT_MODE != "live"):
        result = _apply_override(result, override)
    result = _with_city_names(result)

    async with _LOCK:
        _CACHE[key] = (datetime.now(), result)
    return result


def _with_city_names(status: FlightStatus) -> FlightStatus:
    from app.services.data import airport

    def city(code: str | None) -> str | None:
        return (airport(code) or {}).get("city") if code else None

    return status.model_copy(update={"origin_city": status.origin_city or city(status.origin),
                                     "destination_city": status.destination_city or city(status.destination)})


def set_demo_flight(req: DemoFlightRequest) -> FlightStatus:
    """`POST /api/demo/flight` — перемкнути рейс у cancelled/delayed для демо."""
    flight_iata = req.flight_iata.upper().strip()
    _DEMO_OVERRIDES[flight_iata] = req.model_copy(update={"flight_iata": flight_iata})

    # скинути кеш для цього рейсу, щоб зміна застосувалась негайно
    for key in list(_CACHE):
        if key[0] == flight_iata:
            _CACHE.pop(key, None)

    base = stub_flight(flight_iata) or _mock_base(flight_iata, req.scheduled_dep)
    return _apply_override(base, _DEMO_OVERRIDES[flight_iata])


def clear_demo_override(flight_iata: str) -> dict[str, int]:
    """Скинути демо-перемикання одного рейсу (застосунок: «рейс знову вчасно»)."""
    flight_iata = (flight_iata or "").upper().strip()
    removed = 1 if _DEMO_OVERRIDES.pop(flight_iata, None) else 0
    for key in list(_CACHE):
        if key[0] == flight_iata:
            _CACHE.pop(key, None)
    return {"cleared": removed}


def clear_demo_overrides() -> dict[str, int]:
    _DEMO_OVERRIDES.clear()
    _CACHE.clear()
    return {"cleared": 1}


def demo_overrides() -> dict[str, DemoFlightRequest]:
    return dict(_DEMO_OVERRIDES)

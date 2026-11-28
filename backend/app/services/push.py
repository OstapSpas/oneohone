"""F12 (бонус) — Expo push-сповіщення про зміну статусу рейсу.

Потік:
  1. Застосунок реєструє ExpoPushToken: POST /api/push/register
  2. Бекенд пам'ятає пари (flight_iata -> [token, ...])
  3. Коли статус рейсу змінюється (демо-перемикач або новий статус з API)
     -> POST https://exp.host/--/api/v2/push/send

Токени зберігаються в пам'яті (для хакатону достатньо). Перезапуск сервера
їх чистить — це задокументовано.

Документація: https://docs.expo.dev/push-notifications/sending-notifications/
"""
from __future__ import annotations

import logging
from collections import defaultdict

import httpx

from app.models.schemas import FlightStatus

log = logging.getLogger("push")

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"

# flight_iata -> набір токенів
_WATCHERS: dict[str, set[str]] = defaultdict(set)

# останній відомий статус рейсу -> щоб не спамити однаковими пушами
_LAST_STATUS: dict[str, str] = {}

# людські тексти для кожного статусу
MESSAGES: dict[str, tuple[str, str]] = {
    "cancelled": ("Рейс скасовано", "Ваш рейс {flight} скасовано. Відкрийте застосунок, щоб дізнатись про права на компенсацію."),
    "delayed": ("Рейс затримано", "Рейс {flight} затримано на {delay} хв. Новий час вильоту: {time}."),
    "boarding": ("Посадка розпочалась", "Рейс {flight} — посадка вже триває. Гейт {gate}."),
    "departed": ("Рейс вилетів", "Рейс {flight} вилетів."),
}


def register(token: str, flight_iata: str) -> int:
    """Додати токен до сповіщень по рейсу. Повертає кількість підписників."""
    token = (token or "").strip()
    flight = (flight_iata or "").upper().strip()
    if not token or not flight:
        return 0
    _WATCHERS[flight].add(token)
    log.info("push: %s підписано на %s (усього %d)", token[:14] + "…", flight, len(_WATCHERS[flight]))
    return len(_WATCHERS[flight])


def watchers(flight_iata: str) -> int:
    return len(_WATCHERS.get(flight_iata.upper().strip(), ()))


def all_watchers() -> dict[str, int]:
    return {k: len(v) for k, v in _WATCHERS.items()}


def unregister(token: str, flight_iata: str | None = None) -> int:
    token = (token or "").strip()
    if flight_iata:
        _WATCHERS.get(flight_iata.upper().strip(), set()).discard(token)
        return watchers(flight_iata)
    for tokens in _WATCHERS.values():
        tokens.discard(token)
    return sum(len(v) for v in _WATCHERS.values())


def clear() -> None:
    _WATCHERS.clear()
    _LAST_STATUS.clear()


def build_message(status: FlightStatus) -> dict[str, str] | None:
    """Текст пуша для статусу. None — якщо статус не вартий сповіщення."""
    key = status.status
    if key not in MESSAGES:
        return None
    title, template = MESSAGES[key]
    body = template.format(
        flight=status.flight_iata,
        delay=status.delay_min or 0,
        time=(status.estimated_dep or status.scheduled_dep or "")[11:16] or "—",
        gate=status.gate or "—",
    )
    return {
        "title": title,
        "body": body,
        "data": {
            "type": "flight_status",
            "flight_iata": status.flight_iata,
            "status": status.status,
        },
    }


def status_changed(status: FlightStatus) -> bool:
    """Чи статус справді змінився відтоді, як ми востаннє пушили."""
    previous = _LAST_STATUS.get(status.flight_iata)
    if previous == status.status:
        return False
    _LAST_STATUS[status.flight_iata] = status.status
    return True


async def notify_flight(status: FlightStatus, *, force: bool = False) -> dict:
    """Надіслати пуш усім підписникам рейсу.

    force=True — надіслати навіть якщо статус не змінювався (для демо).
    Ніколи не кидає виняток: у день демо пуш не має ламати відповідь API.
    """
    flight = status.flight_iata
    message = build_message(status)
    if message is None:
        return {"sent": 0, "failed": 0, "tickets": [], "reason": f"статус {status.status} не сповіщається"}

    if not force and not status_changed(status):
        return {"sent": 0, "failed": 0, "tickets": [], "reason": "статус не змінився"}

    tokens = list(_WATCHERS.get(flight, ()))
    if not tokens:
        return {"sent": 0, "failed": 0, "tickets": [], "reason": "немає підписників"}

    payload = [
        {
            "to": token,
            "title": message["title"],
            "body": message["body"],
            "data": message["data"],
            "sound": "default",
            "priority": "high",
        }
        for token in tokens
    ]

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                EXPO_PUSH_URL,
                json=payload,
                headers={"Accept": "application/json", "Content-Type": "application/json"},
            )
            if resp.status_code != 200:
                log.warning("Expo push -> HTTP %s", resp.status_code)
                return {"sent": 0, "failed": len(tokens), "tickets": [], "reason": f"HTTP {resp.status_code}"}
            body = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        log.warning("Expo push error: %s", exc)
        return {"sent": 0, "failed": len(tokens), "tickets": [], "reason": str(exc)}

    tickets = body.get("data") or []
    if isinstance(tickets, dict):  # помилка рівня запиту
        tickets = [tickets]
    sent = sum(1 for t in tickets if t.get("status") == "ok")
    failed = len(tickets) - sent

    log.info("push: %s -> sent=%d failed=%d", flight, sent, failed)
    return {"sent": sent, "failed": failed, "tickets": tickets}

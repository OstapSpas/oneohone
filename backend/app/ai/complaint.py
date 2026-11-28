"""Скарга до авіакомпанії.

Суми й факти підставляє код (``rights.py``), LLM пише лише текст листа.
Якщо ключа немає — працює повноцінний шаблон, який не соромно надіслати.
"""
from __future__ import annotations

import logging

from app.ai import llm, rights
from app.models.schemas import ComplaintRequest, ComplaintResponse

log = logging.getLogger("complaint")

MIN_DELAY_MIN = 180

# Назви авіакомпаній для привітання й підпису
AIRLINE_NAMES: dict[str, str] = {
    "W6": "Wizz Air",
    "FR": "Ryanair",
    "LO": "LOT Polish Airlines",
    "LH": "Lufthansa",
    "OS": "Austrian Airlines",
    "EW": "Eurowings",
    "U2": "easyJet",
    "BA": "British Airways",
    "KL": "KLM",
    "AF": "Air France",
    "TP": "TAP Air Portugal",
    "AZ": "ITA Airways",
    "PS": "Ukraine International Airlines",
}


def _airline_name(code: str) -> str:
    return AIRLINE_NAMES.get((code or "").upper(), code or "авіакомпанія")


def _claim_reason(status: str, delay: int) -> str:
    """Форма знахідного відмінка — речення «Рейс зазнав …»."""
    if status == "cancelled":
        return "скасування"
    if status == "delayed" and delay >= MIN_DELAY_MIN:
        return f"затримки на {delay // 60} год {delay % 60:02d} хв"
    if status == "delayed":
        return f"затримки на {delay} хв"
    return "неналежного виконання зобов'язань за договором перевезення"


def _template(req: ComplaintRequest, amount: int | None, distance: float) -> ComplaintResponse:
    """Детермінований лист — працює без мережі й без LLM."""
    ticket = req.ticket
    flight = req.flight
    airline = _airline_name(ticket.airline_iata)
    delay = int(flight.delay_min or 0)
    reason = _claim_reason(flight.status, delay)

    subject = (
        f"Претензія за Регламентом (ЄС) 261/2004 — рейс {ticket.flight_iata} "
        f"({ticket.from_}–{ticket.to}), PNR {ticket.pnr}"
    )

    compensation_line = (
        f"Відповідно до статті 7 Регламенту (ЄС) 261/2004 прошу виплатити "
        f"компенсацію в розмірі {amount} EUR (відстань рейсу — {distance:.0f} км)."
        if amount
        else "Прошу надати письмове підтвердження причини зміни розкладу."
    )

    details_block = (
        f"\nДодаткові обставини, які прошу врахувати:\n{req.details.strip()}\n"
        if req.details and req.details.strip()
        else ""
    )

    body = f"""До: {airline}
Тема: компенсація за рейс {ticket.flight_iata} ({ticket.date})

Щодо рейсу {ticket.flight_iata} ({ticket.from_} — {ticket.to}) від {ticket.date}

Шановні представники {airline}!

Я, {ticket.passenger_name}, був пасажиром рейсу {ticket.flight_iata} за
бронюванням {ticket.pnr}. Рейс зазнав {reason}.

{compensation_line}

Окрім компенсації, на підставі статті 9 Регламенту я маю право на харчування,
напої, два засоби зв'язку, а за потреби — на готель і трансфер. Якщо ці
послуги не були надані, прошу відшкодувати мої витрати за доданими чеками.

{details_block}
Прошу надати відповідь протягом 2 місяців згідно з вимогами Регламенту.
У разі відмови або відсутності відповіді я звернусь до національного органу
з прав пасажирів та скористаюсь процедурою онлайн-вирішення спорів ЄС.

З повагою,
{ticket.passenger_name}
PNR: {ticket.pnr}
Місце: {ticket.seat or '—'}
"""

    return ComplaintResponse(
        subject=subject,
        body=body.strip(),
        to_email=rights.AIRLINE_COMPLAINT_EMAILS.get((ticket.airline_iata or "").upper()),
    )


def write_complaint(req: ComplaintRequest) -> ComplaintResponse:
    """Скласти претензію. Ніколи не кидає — завжди повертає текст."""
    ticket = req.ticket
    flight = req.flight

    # --- факти рахує код ---------------------------------------------
    distance, intra_eu = rights._distance_km(ticket.from_, ticket.to)
    delay = int(flight.delay_min or 0)
    eligible = flight.status == "cancelled" or (
        flight.status == "delayed" and delay >= MIN_DELAY_MIN
    )
    amount = rights.compensation_eur(distance, intra_eu) if (eligible and distance) else None

    template = _template(req, amount, distance)

    # --- LLM лише переписує, не змінюючи фактів ----------------------
    polished = _polish(req, template, amount=amount, distance=distance, delay=delay)
    if polished:
        statement, letter = polished
        template = ComplaintResponse(
            subject=statement or template.subject,
            body=letter or template.body,
            to_email=template.to_email,
        )

    return template


def _polish(
    req: ComplaintRequest,
    template: ComplaintResponse,
    *,
    amount: int | None,
    distance: float,
    delay: int,
) -> tuple[str, str] | None:
    """LLM переписує тему та тіло. ``None`` — лишаємо шаблон."""
    if not llm.available():
        return None

    prompt = (
        "Перепиши цю претензію до авіакомпанії українською мовою.\n"
        "Вимоги:\n"
        "- офіційний, але живий діловий стиль;\n"
        "- збережи ВСІ факти, дати, номери, суми та посилання на статті;\n"
        "- не додавай фактів, яких немає в оригіналі;\n"
        "- структура: тема листа, потім тіло.\n"
        f"Сума компенсації: {amount if amount else 'не належить'}; "
        f"відстань: {distance:.0f} км; затримка: {delay} хв.\n\n"
        f"ТЕМА:\n{template.subject}\n\nТІЛО:\n{template.body}"
    )
    result = llm.generate_json(
        prompt,
        system=(
            "Ти — юрист, який готує офіційні претензії до авіакомпаній. "
            "Пишеш українською. Не вигадуєш фактів і не змінюєш сум."
        ),
        json_schema={
            "type": "object",
            "properties": {
                "subject": {"type": "string"},
                "body": {"type": "string"},
            },
            "required": ["subject", "body"],
        },
    )
    if not result:
        return None
    subject = str(result.get("subject") or "").strip()
    body = str(result.get("body") or "").strip()
    if not subject or not body:
        return None
    return subject, body

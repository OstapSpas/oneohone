"""EU261/2004 — права пасажира.

Ключове рішення: **сума компенсації рахується кодом, а не моделлю**. LLM
не має права «вигадати» 600 € — це юридична сума, яка залежить лише від
відстані рейсу та напрямку. Модель використовується тільки для того, щоб
переписати готовий висновок людською мовою.
"""
from __future__ import annotations

import logging

from app.ai import llm
from app.models.schemas import FlightStatus, RightsResponse, Source, Ticket
from app.services import data, geo

log = logging.getLogger("rights")

EU261_URL = "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32004R0261"
EU_ODR_URL = "https://ec.europa.eu/consumers/odr/"
BUD_INFO_URL = "https://www.bud.hu/en/passengers/passenger-rights"

# Пороги EU261 Art. 7
TIER_1_KM = 1500
TIER_2_KM = 3500

DELAY_THRESHOLD_MIN = 180  # 3 години
EARLY_NOTICE_DAYS = 14


# --------------------------------------------------------------------------
# Розрахунок
# --------------------------------------------------------------------------
def compensation_eur(distance_km: float, intra_eu: bool) -> int:
    """EU261 Art. 7: 250 / 400 / 600 €."""
    if distance_km <= TIER_1_KM:
        return 250
    if intra_eu or distance_km <= TIER_2_KM:
        return 400
    return 600


def _is_eu_airport(iata: str) -> bool:
    """Аеропорт у ЄС (не лише Шенген — Велика Британія вже ні, Ірландія так)."""
    airport = data.airport(iata)
    if not airport:
        return False
    return airport.get("cc") in _EU_COUNTRIES


_EU_COUNTRIES = {
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
    "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK",
    "SI", "ES", "SE",
    # EEA / асоційовані — EU261 застосовується
    "IS", "LI", "NO", "CH",
}


def _distance_km(from_iata: str, to_iata: str) -> tuple[float, bool]:
    """Відстань великого кола + чи рейс усередині ЄС."""
    known = geo.airport_distance_km(from_iata, to_iata)
    intra_eu = _is_eu_airport(from_iata) and _is_eu_airport(to_iata)
    if known is not None:
        return known, intra_eu
    return 0.0, intra_eu


def _delay_minutes(flight: FlightStatus | None) -> int:
    if not flight:
        return 0
    if flight.delay_min:
        return int(flight.delay_min)
    # інколи провайдер не дає delay_min — рахуємо з різниці часів
    if flight.estimated_dep and flight.scheduled_dep:
        try:
            from datetime import datetime

            scheduled = datetime.fromisoformat(flight.scheduled_dep)
            estimated = datetime.fromisoformat(flight.estimated_dep)
            return max(0, int((estimated - scheduled).total_seconds() // 60))
        except ValueError:
            return 0
    return 0


# --------------------------------------------------------------------------
# Тексти
# --------------------------------------------------------------------------
def _care_list(delay: int) -> list[str]:
    """EU261 Art. 9 — допомога надається незалежно від причини."""
    if delay < 120:
        return []
    items = [
        "Харчування та напої відповідно до часу очікування (ваучери на стійці авіакомпанії)",
        "Два безкоштовні дзвінки або повідомлення електронною поштою",
    ]
    if delay >= 300:
        items.append("Готель на ніч, якщо виліт перенесено на наступний день")
        items.append("Трансфер між аеропортом і готелем")
    items.append("Альтернативний рейс або повернення повної вартості квитка (Art. 8)")
    return items


def _conditions(status: str) -> list[str]:
    base = [
        "Надзвичайні обставини: складні погодні умови, страйк авіадиспетчерів, "
        "загроза безпеці — компенсація не виплачується",
        "Вас попередили про скасування за 14 днів і більше до вильоту",
        "Вам запропонували альтернативний рейс із прибуттям у межах 2–4 годин "
        "від початкового часу",
    ]
    if status == "cancelled":
        base.append(
            "Технічна несправність літака **не** вважається надзвичайною "
            "обставиною — компенсація належить"
        )
    return base


def _build_summary(
    *, eligible: bool, status: str, delay: int, amount: int, distance: float
) -> str:
    if status == "cancelled":
        if eligible:
            return (
                f"Рейс скасовано. Відстань {distance:.0f} км — вам належить "
                f"компенсація {amount} € на пасажира та допомога в аеропорту."
            )
        return (
            "Рейс скасовано. Компенсація не належить, але авіакомпанія "
            "зобов'язана надати допомогу та альтернативний рейс."
        )
    if status == "delayed" or delay > 0:
        if eligible:
            return (
                f"Затримка {delay} хв — це понад 3 години. Відстань "
                f"{distance:.0f} км, тому належить {amount} € на пасажира."
            )
        return (
            f"Затримка {delay} хв. Компенсація настає після 3 годин "
            f"запізнення в пункт призначення, але допомога в аеропорту "
            f"належить уже зараз."
        )
    return (
        "Ваш рейс за розкладом — підстав для компенсації немає. "
        "Права за EU261 діють, якщо рейс скасують або затримають понад 3 години."
    )


# --------------------------------------------------------------------------
# Публічне API
# --------------------------------------------------------------------------
def get_rights(
    flight_iata: str,
    *,
    flight: FlightStatus | None = None,
    ticket: Ticket | None = None,
) -> RightsResponse:
    """Розрахувати права для рейсу.

    ``flight`` і ``ticket`` передаються, якщо роутер їх уже завантажив;
    інакше маршрут визначається з коду рейсу/квитка.
    """
    # --- напрямок ---------------------------------------------------------
    from_iata = (ticket.from_ if ticket else None) or _guess_origin(flight_iata)
    to_iata = (ticket.to if ticket else None) or _guess_destination(flight_iata, from_iata)

    distance, intra_eu = _distance_km(from_iata, to_iata)

    # --- статус -----------------------------------------------------------
    status = (flight.status if flight else "scheduled") or "scheduled"
    delay = _delay_minutes(flight)

    # EU261 діє, якщо виліт або приліт у ЄС
    in_scope = _is_eu_airport(from_iata) or _is_eu_airport(to_iata)

    amount = compensation_eur(distance, intra_eu) if distance else 250

    eligible = in_scope and (
        status == "cancelled" or (status == "delayed" and delay >= DELAY_THRESHOLD_MIN)
    )

    summary = _build_summary(
        eligible=eligible,
        status=status,
        delay=delay,
        amount=amount,
        distance=distance,
    )

    # --- LLM лише «полірує» готовий висновок ------------------------------
    polished = _polish(summary, status=status, delay=delay, amount=amount, distance=distance)
    if polished:
        summary = polished

    sources = [
        Source(title="Регламент (ЄС) 261/2004, стаття 7", url=EU261_URL),
        Source(title="Budapest Airport — права пасажира", url=BUD_INFO_URL),
    ]
    if eligible:
        sources.append(Source(title="ЄС — онлайн-вирішення спорів (ODR)", url=EU_ODR_URL))

    return RightsResponse(
        summary=summary,
        compensation_eur=amount if eligible else None,
        care=_care_list(delay if status != "cancelled" else max(delay, 120)),
        conditions=_conditions(status),
        sources=sources,
    )


def _polish(summary: str, *, status: str, delay: int, amount: int, distance: float) -> str | None:
    """Переписати висновок природною мовою. ``None`` — лишаємо як є."""
    if not llm.available():
        return None
    prompt = (
        "Перепиши цей висновок про права пасажира українською мовою.\n"
        "Правила: 2–3 речення, без вступів на кшталт «звісно» чи «ось».\n"
        "НЕ змінюй суму компенсації та числові факти — вони вже правильні.\n"
        "Дані: статус={status}, затримка={delay} хв, сума={amount} €, "
        "відстань={distance:.0f} км.\n"
        "Висновок: {summary}"
    ).format(status=status, delay=delay, amount=amount, distance=distance, summary=summary)

    text = llm.generate(
        prompt,
        system=(
            "Ти — юрист з прав пасажирів ЄС. Відповідаєш стисло й точно, "
            "не вигадуєш фактів, не змінюєш суми."
        ),
    )
    return text.strip() if text else None


def _guess_origin(flight_iata: str) -> str:
    """BUD — домашній аеропорт: якщо не знаємо напевно, вважаємо виліт звідси."""
    return "BUD"


def _guess_destination(flight_iata: str, origin: str) -> str:
    """Без даних про рейс — беремо типовий напрямок лоукостера з BUD (Лондон)."""
    return "LTN"


def supported_airlines() -> dict[str, str]:
    """Адреси для скарг. Використовується в complaint.py та на екрані «Права»."""
    return dict(AIRLINE_COMPLAINT_EMAILS)


AIRLINE_COMPLAINT_EMAILS: dict[str, str] = {
    "W6": "customer.relations@wizzair.com",
    "FR": "eu261@ryanair.com",
    "LO": "reklamacje@lot.pl",
    "LH": "customer.relations@lufthansa.com",
    "OS": "customer.relations@austrian.com",
    "EW": "eu261@eurowings.com",
    "U2": "easyjet.customer.service@easyjet.com",
    "BA": "customer.relations@britishairways.com",
    "KL": "customer.relations@klm.com",
    "AF": "customer.relations@airfrance.fr",
    "TP": "customer.relations@tap.pt",
    "AZ": "customer.relations@ita-airways.com",
    "PS": "claim@flyuia.com",
}

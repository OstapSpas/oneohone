"""Чат-агент: розуміє намір, кличе «інструменти», збирає відповідь.

Архітектура навмисно **детермінована зверху**: намір визначається кодом
(ключові слова + контекст рейсу), а не моделлю. Модель генерує текст
відповіді на основі вже зібраних фактів. Причина проста — на сцені не можна
допустити, щоб LLM вигадав неіснуючий гейт або вигадану ціну.

Якщо ``GEMINI_API_KEY`` немає — працює шаблонний генератор, який дає
осмислену відповідь із тих самих фактів.
"""
from __future__ import annotations

import logging
import re

from app.ai import llm, rag, rights
from app.models.schemas import (
    ChatRequest,
    ChatResponse,
    OpenScreenAction,
    ShowPlacesAction,
    ShowRouteAction,
    Source,
)
from app.services import data, geo, graph

log = logging.getLogger("agent")

# --------------------------------------------------------------------------
# Наміри
# --------------------------------------------------------------------------
INTENT_PATTERNS: dict[str, list[str]] = {
    "route": [
        r"як (дійти|дістатись|пройти|потрапити)", r"маршрут", r"дорогу", r"де знаходиться",
        r"де знаходить", r"як знайти", r"проведи", r"покажи шлях", r"скільки йти",
        r"далеко (до|від)", r"\broute\b", r"\bhow (do i|to) get\b",
    ],
    "food": [r"поїсти", r"їсти", r"їжа", r"голодн", r"ресторан", r"перекус", r"кафе", r"кава", r"coffee", r"food", r"eat"],
    "pharmacy": [r"аптек", r"ліки", r"лікарств", r"pharmacy", r"medicine"],
    "toilet": [r"туалет", r"вбиральн", r"toilet", r"restroom", r"wc"],
    "shop": [r"магазин", r"куп", r"duty", r"шоп", r"shop", r"buy"],
    "atm": [r"банкомат", r"гроші", r"зняти", r"atm", r"cash", r"обмін", r"exchange"],
    "lounge": [r"лаунж", r"lounge", r"відпочити", r"тих", r"quiet"],
    "medical": [r"медик", r"лікар", r"погано", r"first aid", r"doctor", r"emergency"],
    "luggage": [r"камера схову", r"залишити (сумк|багаж|речі)", r"luggage storage", r"left luggage"],
    "prm": [r"\bprm\b", r"візок", r"інвалід", r"доступн", r"wheelchair", r"accessible"],
    "gate": [r"гейт", r"\bgate\b", r"вихід на посадку"],
    "rights": [
        r"прав", r"компенсац", r"відшкод", r"скасу\w*", r"затрим\w*", r"відмін\w*",
        r"eu ?261", r"refund", r"скарг\w*", r"претенз\w*", r"compensation", r"claim",
    ],
    "transport": [
        r"автобус", r"таксі", r"bolt", r"до центру", r"в місто", r"100e", r"200e",
        r"транспорт", r"як доїхати", r"bus", r"taxi",
    ],
    "hotel": [r"готел", r"переночув", r"ночівл", r"hotel", r"sleep", r"accommodation"],
    "timing": [
        r"скільки часу", r"коли приїха", r"за скільки", r"встигн", r"запізн",
        r"скільки заклад", r"how early", r"how long",
    ],
    "flight": [r"мій рейс", r"статус рейсу", r"коли виліт", r"коли посадка", r"\bflight\b", r"\bboarding\b"],
}

# Категорії місць для кожного «побутового» наміру
INTENT_CATEGORY: dict[str, str] = {
    "food": "food,cafe",
    "pharmacy": "pharmacy",
    "toilet": "toilet",
    "shop": "shop",
    "atm": "atm",
    "lounge": "lounge",
    "medical": "medical",
    "luggage": "luggage_storage",
    "prm": "prm_assist",
    "gate": "gate",
}

INTENT_SCREEN: dict[str, str] = {
    "rights": "disruption",
    "flight": "flight",
    "transport": "map",
}


_CITY_WORDS = re.compile(r"центр|місто|city|downtown|вокзал|готел|hotel|bus|таксі|taxi|100e|200e")

_TERMINAL_WORDS = re.compile(r"гейт|gate|термінал|lounge|лаунж|аптек|туалет|wc|кафе|магазин|security|контрол")


def detect_intents(message: str) -> list[str]:
    """Усі наміри, які впізнано в повідомленні (порядок = порядок пріоритету)."""
    text = message.lower()
    found: list[str] = []
    for intent, patterns in INTENT_PATTERNS.items():
        if any(re.search(pattern, text) for pattern in patterns):
            found.append(intent)

    # «як дістатись до центру» — це транспорт, а не маршрут терміналом.
    # Залишаємо route лише якщо в питанні справді є точка всередині будівлі.
    if "route" in found and "transport" in found:
        if _CITY_WORDS.search(text) and not _TERMINAL_WORDS.search(text):
            found.remove("route")

    return found


# --------------------------------------------------------------------------
# Інструменти
# --------------------------------------------------------------------------
def _find_places(categories: str, *, origin_node: str | None, limit: int = 3) -> list[dict]:
    """Місця заданих категорій, відсортовані за відстанню по графу."""
    wanted = {c.strip() for c in categories.split(",") if c.strip()}
    items = [p for p in data.places() if p.get("category") in wanted]
    if not items:
        return []

    if origin_node:
        source = graph.resolve_point(origin_node)
        if source:
            scored: list[tuple[float, dict]] = []
            for place in items:
                distance = graph.distance_between_nodes(source, place["node_id"])
                scored.append((distance if distance is not None else 1e9, place))
            scored.sort(key=lambda pair: pair[0])
            items = [place for _, place in scored]

    return items[:limit]


def _open_now(place: dict) -> str:
    """«зараз відчинено» / «зачинено» / порожньо."""
    hours = place.get("hours")
    if not hours:
        return ""
    return "відчинено зараз" if geo.is_open_now(hours) else "зачинено зараз"


def _describe_place(place: dict, origin_node: str | None) -> str:
    parts = [place.get("name", place["id"])]
    if place.get("zone"):
        zone_names = {
            "landside": "landside",
            "airside_schengen": "airside, Шенген",
            "airside_non_schengen": "airside, не-Шенген",
        }
        parts.append(zone_names.get(place["zone"], place["zone"]))
    if place.get("floor"):
        parts.append(f"поверх {place['floor']}")
    if place.get("hours"):
        state = _open_now(place)
        parts.append(f"години: {place['hours']}" + (f" ({state})" if state else ""))
    if origin_node:
        source = graph.resolve_point(origin_node)
        if source:
            distance = graph.distance_between_nodes(source, place["node_id"])
            if distance is not None:
                parts.append(f"~{int(distance)} м")
    return " · ".join(parts)


def _flight_line(req: ChatRequest) -> str | None:
    flight = req.flight
    if not flight:
        return None
    names = {
        "scheduled": "за розкладом",
        "boarding": "триває посадка",
        "delayed": "затримано",
        "cancelled": "скасовано",
        "departed": "вилетів",
    }
    pieces = [f"Рейс {flight.flight_iata}", names.get(flight.status, flight.status)]
    if flight.delay_min:
        pieces.append(f"затримка {flight.delay_min} хв")
    if flight.gate:
        pieces.append(f"гейт {flight.gate}")
    if flight.terminal:
        pieces.append(f"термінал {flight.terminal}")
    return ", ".join(pieces) + "."


def _gate_place(req: ChatRequest) -> tuple[dict | None, str]:
    """Знайти місце-гейт для рейсу.

    Гейт із квитка може бути відсутній у схемі терміналу (або в схемі взагалі
    немає такої зони). У цьому разі НЕ підставляємо перший-ліпший гейт —
    це дало б маршрут не туди. Повертаємо (None, пояснення для пасажира).
    """
    gate = (req.flight.gate if req.flight and req.flight.gate else "") or ""
    gate = gate.strip().upper().replace(" ", "")

    if gate:
        place_id = f"gate_{gate.lower()}"
        found = next((p for p in data.places() if p["id"] == place_id), None)
        if found:
            return found, ""
        return None, (
            f"У схемі терміналу немає гейта {gate} — уточніть номер на табло. "
            f"Показую карту: доступні гейти A1–A4 та B2–B4."
        )

    fallback = next((p for p in data.places() if p.get("category") == "gate"), None)
    if fallback is None:
        return None, "У схемі терміналу немає гейтів — подивіться табло на місці."
    return fallback, ""


# --------------------------------------------------------------------------
# Складання відповіді
# --------------------------------------------------------------------------
def _build_facts(req: ChatRequest, intents: list[str]) -> tuple[list[str], list, list]:
    """Зібрати факти, джерела та дії. Повертає (факти, джерела, дії)."""
    facts: list[str] = []
    sources: list[Source] = []
    actions: list = []

    # Точка старту — лише те, що пасажир реально вказав. Гейт із квитка —
    # це ПУНКТ ПРИЗНАЧЕННЯ, підставляти його як «ви зараз тут» не можна.
    origin = req.location_node or None

    # --- рейс ---------------------------------------------------------
    flight_line = _flight_line(req)
    if flight_line and ("flight" in intents or "rights" in intents):
        facts.append(flight_line)

    # --- побутові місця ----------------------------------------------
    for intent in intents:
        category = INTENT_CATEGORY.get(intent)
        if not category:
            continue
        # «скільки йти до гейта» — це маршрут, а не список гейтів
        if intent == "gate" and "route" in intents:
            continue
        places = _find_places(category, origin_node=origin)
        if not places:
            continue
        label = {
            "food": "Де поїсти",
            "pharmacy": "Аптека",
            "toilet": "Туалети",
            "shop": "Магазини",
            "atm": "Банкомати",
            "lounge": "Лаунжі",
            "medical": "Медична допомога",
            "luggage": "Камера схову",
            "prm": "Допомога PRM",
            "gate": "Гейти",
        }.get(intent, "Варіанти")
        lines = [f"{label}:"]
        for place in places:
            lines.append(f"• {_describe_place(place, origin)}")
        facts.append("\n".join(lines))

        if len(places) == 1:
            actions.append(ShowRouteAction(to_place_id=places[0]["id"]))
        else:
            actions.append(ShowPlacesAction(place_ids=[p["id"] for p in places]))
        break  # одна «побутова» тема на відповідь — інакше каша

    # --- маршрут ------------------------------------------------------
    if "route" in intents:
        if not origin:
            facts.append(
                "Щоб прокласти маршрут, скажіть, де ви зараз — натисніть «Де я?» "
                "і сфотографуйте табличку, або торкніться точки на карті."
            )
            actions.append(OpenScreenAction(screen="map"))
        else:
            gate_place, gate_note = _gate_place(req)
            if gate_place is None:
                # Гейта немає в схемі терміналу — не вигадуємо маршрут.
                facts.append(gate_note)
                actions.append(OpenScreenAction(screen="map"))
            else:
                result = graph.route(origin, gate_place["node_id"])
                if result:
                    facts.append(
                        f"Маршрут до {gate_place['name']}: ~{int(result.distance_m)} м, "
                        f"{result.minutes:.0f} хв."
                    )
                    for step in result.steps[:4]:
                        facts.append(f"• {step}")
                    actions.append(ShowRouteAction(to_place_id=gate_place["id"]))
                else:
                    facts.append(
                        f"До {gate_place['name']} маршрут не знайдено з цієї точки. "
                        f"Уточніть, де ви стоїте, або подивіться карту."
                    )
                    actions.append(OpenScreenAction(screen="map"))

    # --- права --------------------------------------------------------
    if "rights" in intents:
        rights_result = rights.get_rights(
            req.ticket.flight_iata if req.ticket else (req.flight.flight_iata if req.flight else "W62269"),
            flight=req.flight,
            ticket=req.ticket,
        )
        # Якщо пасажир питає гіпотетично («що робити, якщо скасують»),
        # статус рейсу не застосовуємо — інакше відповідь суперечить питанню.
        if req.flight and req.flight.status in {"cancelled", "delayed"}:
            facts.append(rights_result.summary)
        else:
            amount = rights_result.compensation_eur or 250
            facts.append(
                f"За Регламентом ЄС 261/2004: якщо рейс скасують або затримають "
                f"понад 3 години, вам належить компенсація {amount} € на пасажира."
            )
        if rights_result.care:
            facts.append("Допомога: " + "; ".join(rights_result.care[:3]))
        sources.extend(rights_result.sources[:2])
        actions.append(OpenScreenAction(screen="disruption"))

    # --- транспорт ----------------------------------------------------
    if "transport" in intents:
        facts.append(
            "Автобус 100E з терміналу 2 до Deák Ferenc tér: ~40 хв, 2 500 HUF, "
            "оплата карткою у валідаторі, ходить цілодобово (вдень кожні 15 хв). "
            "Таксі/Bolt до центру — 9 000–12 000 HUF, 30–45 хв."
        )
        actions.append(OpenScreenAction(screen="map"))

    # --- готелі -------------------------------------------------------
    if "hotel" in intents:
        hotels = sorted(data.hotels(), key=lambda h: h.get("distance_km") or 99)[:3]
        if hotels:
            facts.append(
                "Найближчі готелі: "
                + "; ".join(f"{h['name']} ({h.get('distance_km')} км)" for h in hotels)
            )

    # --- час ----------------------------------------------------------
    if "timing" in intents:
        facts.append(
            "Рекомендований час прибуття: 2 години для Шенгену, 3 години для "
            "рейсів поза Шенгеном. Реєстрація закривається за 40 хвилин до вильоту, "
            "контроль безпеки радимо проходити за 1.5 години."
        )

    # --- RAG (додатковий контекст) ------------------------------------
    # Маршрут рахує граф, а не база знань: будь-яка стаття тут лише шум.
    # («скільки йти до гейта» інакше тягне статтю про час на аеропорт.)
    if "route" in intents and "rights" not in intents:
        return facts, sources, actions

    # якщо питання про права — пріоритет документу про EU261, інакше
    # «скасували рейс» тягне статтю про час на аеропорт
    relevant = rag.retrieve(req.message, k=4)
    if "rights" in intents:
        rights_query = f"{req.message} EU261 компенсація права пасажира скасування затримка"
        rights_docs = [item for item in rag.retrieve(rights_query, k=4) if "прав" in item["title"].lower()]
        if rights_docs:
            relevant = rights_docs[:2]

    # Якщо намір уже дав конкретні факти (знайшли аптеку, гейт, ціну квитка),
    # то другорядні документи лише шумлять — беремо один найкращий.
    limit = 1 if any(i in INTENT_CATEGORY for i in intents) else 2
    seen_titles: set[str] = set()
    for item in relevant[:limit]:
        if item["score"] < max(0.35, relevant[0]["score"] * 0.8):
            continue
        facts.append(f"Довідка («{item['title']}»): {rag.snippet(item['text'], req.message)}")
        # Один документ може дати кілька чанків — у списку джерел він має
        # зʼявитись один раз.
        if item.get("url") and item["title"] not in seen_titles:
            seen_titles.add(item["title"])
            sources.append(Source(title=item["title"], url=item["url"]))

    return facts, sources, actions


def _template_answer(req: ChatRequest, intents: list[str], facts: list[str]) -> str:
    """Відповідь без LLM — із тих самих фактів, у людському вигляді."""
    if not facts:
        return (
            "Я допомагаю з навігацією терміналом BUD, статусом рейсу, правами "
            "пасажира та транспортом до міста. Спитайте, наприклад: «де аптека?», "
            "«скільки йти до гейта?», «що робити, якщо рейс скасували?»"
        )

    greeting = ""
    if req.ticket:
        name = req.ticket.passenger_name.split("/")[0].split(" ")[0].title()
        greeting = f"{name}, "

    body = "\n".join(facts)
    text = f"{greeting}ось що знаю:\n\n{body}"
    # перша літера — велика (рядок міг початись із звертання або без нього)
    return text[0].upper() + text[1:] if text else text


def _confidence(facts: list[str], intents: list[str]) -> str:
    if not facts:
        return "low"
    if intents and any(i in facts[0].lower() for i in intents):
        return "high"
    return "high" if len(facts) >= 2 else "medium"


SYSTEM_PROMPT = (
    "Ти — консультант аеропорту Будапешта (BUD) у застосунку BUD Buddy. "
    "Відповідай українською, стисло (2–5 речень або короткий список), "
    "по-людськи, без вступів на кшталт «звісно» чи «я розумію». "
    "Використовуй ЛИШЕ наведені факти — не вигадуй назв, цін, номерів гейтів "
    "чи часу. Якщо фактів бракує, так і скажи й запропонуй уточнити."
)


def _llm_answer(req: ChatRequest, facts: list[str]) -> str | None:
    """Згенерувати відповідь із фактів. ``None`` — LLM недоступний."""
    if not llm.available() or not facts:
        return None

    context = "\n".join(facts)
    history = ""
    if req.history:
        recent = req.history[-4:]
        history = "\n".join(f"{m.role}: {m.content}" for m in recent)
        history = f"\nПопередня розмова:\n{history}\n"

    prompt = (
        f"Питання пасажира: {req.message}\n"
        f"{history}\n"
        f"Факти, які зібрав застосунок:\n{context}\n\n"
        "Сформулюй відповідь на основі цих фактів."
    )
    return llm.generate(prompt, system=SYSTEM_PROMPT)


def answer(req: ChatRequest) -> ChatResponse:
    """Головна точка входу чату. Ніколи не кидає виняток."""
    try:
        message = (req.message or "").strip()
        if not message:
            return ChatResponse(
                answer="Напишіть запитання — наприклад, «де аптека?» або «скільки йти до гейта?».",
                confidence="low",
            )

        intents = detect_intents(message)
        facts, sources, actions = _build_facts(req, intents)

        text = _llm_answer(req, facts) or _template_answer(req, intents, facts)

        return ChatResponse(
            answer=text,
            sources=sources,
            confidence=_confidence(facts, intents),
            actions=actions,
        )
    except Exception as exc:  # остання лінія оборони — чат не має падати
        log.exception("agent: непередбачена помилка: %s", exc)
        return ChatResponse(
            answer=(
                "Не вдалось обробити запит. Спробуйте переформулювати або "
                "відкрийте карту терміналу."
            ),
            confidence="low",
        )

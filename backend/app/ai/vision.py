"""«Де я?» — розпізнати текст таблички на фото і знайти вузол графа.

Ланцюжок:
1. LLM Vision (Gemini) читає текст із зображення.
2. ``rapidfuzz`` зіставляє прочитане зі ``signs.json`` (кожна табличка має
   список очікуваних написів, включно з угорськими варіантами).
3. Повертаємо ``node_id`` вузла графа + впевненість.

Якщо Vision недоступний — повертаємо ``confidence="low"`` і **не** вигадуємо
вузол: краще хай фронт запропонує ручний вибір, ніж показати хибний маршрут.
"""
from __future__ import annotations

import logging

from rapidfuzz import fuzz, process

from app.ai import llm
from app.models.schemas import LocateResponse
from app.services import data

log = logging.getLogger("vision")

# Пороги схожості
HIGH = 88.0
MEDIUM = 74.0

VISION_PROMPT = (
    "Ти читаєш написи в аеропорту Будапешта. Поверни ЛИШЕ текст, який бачиш "
    "на зображенні — великими літерами, без пояснень, без лапок. "
    "Якщо це номер гейта, поверни його у вигляді 'GATE A12'. "
    "Якщо кілька написів — поверни найбільший і найпомітніший. "
    "Якщо тексту немає — поверни порожній рядок."
)


def sign_nodes() -> list[dict]:
    """Таблички з ``backend/data/signs.json``: ``[{node_id, expected_texts}]``."""
    return data.signs()


# сумісність із попереднім імпортом
SIGN_NODES: list[dict] = []


def _normalize(text: str) -> str:
    """Верхній регістр, без зайвих пробілів і пунктуації."""
    cleaned = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in text.upper())
    return " ".join(cleaned.split())


def _candidates() -> list[tuple[str, str]]:
    """Плаский список (напис, node_id) для fuzzy-пошуку."""
    pairs: list[tuple[str, str]] = []
    for sign in sign_nodes():
        node_id = sign.get("node_id")
        if not node_id:
            continue
        for expected in sign.get("expected_texts", []):
            normalized = _normalize(str(expected))
            if normalized:
                pairs.append((normalized, str(node_id)))
    return pairs


def match_text(text: str) -> tuple[str | None, float]:
    """Зіставити прочитаний текст із табличками. Повертає (node_id, score)."""
    normalized = _normalize(text)
    if not normalized:
        return None, 0.0

    pairs = _candidates()
    if not pairs:
        return None, 0.0

    choices = [label for label, _ in pairs]
    best = process.extractOne(normalized, choices, scorer=fuzz.WRatio)
    if not best:
        return None, 0.0

    _, score, index = best
    return pairs[index][1], float(score)


def _confidence(score: float) -> str:
    if score >= HIGH:
        return "high"
    if score >= MEDIUM:
        return "medium"
    return "low"


def locate(image: bytes, mime_type: str = "image/jpeg") -> LocateResponse:
    """Знайти, де стоїть пасажир, за фотографією таблички."""
    if not image:
        return LocateResponse(node_id=None, read_text="", confidence="low")

    read_text = llm.generate_vision(VISION_PROMPT, image, mime_type=mime_type)

    if not read_text:
        log.info("vision: LLM недоступний або нічого не розпізнав — без вузла")
        return LocateResponse(node_id=None, read_text="", confidence="low")

    read_text = read_text.strip().strip('"').strip()
    node_id, score = match_text(read_text)
    confidence = _confidence(score)

    if confidence == "low":
        log.info("vision: «%s» не зіставлено (score=%.1f)", read_text, score)
        return LocateResponse(node_id=None, read_text=read_text, confidence="low")

    place_id = _place_for_node(node_id)
    log.info("vision: «%s» -> %s (%s, %.1f)", read_text, node_id, confidence, score)
    return LocateResponse(
        node_id=node_id,
        place_id=place_id,
        read_text=read_text,
        confidence=confidence,
    )


def _place_for_node(node_id: str | None) -> str | None:
    """Знайти ``place.id``, який стоїть на цьому вузлі (для показу на карті)."""
    if not node_id:
        return None
    for place in data.places():
        if place.get("node_id") == node_id:
            return str(place.get("id"))
    return None


def stats() -> dict:
    """Діагностика: скільки табличок і скільки з них мають місце на карті."""
    signs = sign_nodes()
    with_place = sum(1 for s in signs if _place_for_node(s.get("node_id")))
    return {
        "signs": len(signs),
        "with_place": with_place,
        "vision_model": llm.VISION_MODEL if llm.available() else "fallback(no-key)",
    }

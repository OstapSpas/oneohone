"""Єдина точка доступу до LLM.

Провайдер змінюється тут: зараз Gemini (google-genai). Якщо ключа немає —
функції повертають ``None``, і виклик згори переходить на детермінований
фолбек. Це навмисно: на сцені застосунок має працювати навіть без мережі.
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any

from app.config import GEMINI_API_KEY, LLM_EMBED_MODEL, LLM_TEXT_MODEL, LLM_VISION_MODEL

log = logging.getLogger("llm")

TEXT_MODEL = LLM_TEXT_MODEL
VISION_MODEL = LLM_VISION_MODEL
EMBED_MODEL = LLM_EMBED_MODEL

_API_KEY = GEMINI_API_KEY

_client: Any = None
_client_failed = False


def available() -> bool:
    """Чи налаштований LLM (ключ є і клієнт створився)."""
    return _get_client() is not None


def _get_client() -> Any:
    global _client, _client_failed
    if _client is not None:
        return _client
    if _client_failed or not _API_KEY:
        return None
    try:
        from google import genai  # type: ignore

        _client = genai.Client(api_key=_API_KEY)
        log.info("LLM: Gemini клієнт готовий (%s)", TEXT_MODEL)
        return _client
    except Exception as exc:  # pragma: no cover — залежить від середовища
        _client_failed = True
        log.warning("LLM: не вдалось створити клієнт (%s) — працюємо на фолбеках", exc)
        return None


def _strip_json(text: str) -> str:
    """Прибирає ```json ... ``` обгортку, яку модель інколи додає."""
    text = text.strip()
    fence = re.match(r"^```(?:json)?\s*(.+?)\s*```$", text, re.DOTALL)
    return fence.group(1) if fence else text


def _generate(
    model: str,
    contents: Any,
    system: str | None,
    json_schema: dict | None,
) -> str | None:
    client = _get_client()
    if client is None:
        return None
    try:
        from google.genai import types  # type: ignore

        config: dict[str, Any] = {"temperature": 0.35, "max_output_tokens": 900}
        if system:
            config["system_instruction"] = system
        if json_schema:
            config["response_mime_type"] = "application/json"
            config["response_schema"] = json_schema

        response = client.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(**config),
        )
        text = getattr(response, "text", None)
        return text.strip() if text else None
    except Exception as exc:
        log.warning("LLM: помилка генерації (%s: %s) — фолбек", type(exc).__name__, exc)
        return None


def generate(
    prompt: str,
    *,
    system: str | None = None,
    json_schema: dict | None = None,
    model: str | None = None,
) -> str | None:
    """Текст. Повертає ``None``, якщо LLM недоступний або сталася помилка."""
    return _generate(model or TEXT_MODEL, prompt, system, json_schema)


def generate_json(
    prompt: str,
    *,
    system: str | None = None,
    json_schema: dict | None = None,
    model: str | None = None,
) -> dict | None:
    """Текст із JSON-відповіддю. Ніколи не кидає — ``None`` замість винятку."""
    raw = generate(prompt, system=system, json_schema=json_schema, model=model)
    if not raw:
        return None
    try:
        parsed = json.loads(_strip_json(raw))
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError as exc:
        log.warning("LLM: відповідь не JSON (%s): %.120s", exc, raw)
        return None


def generate_vision(prompt: str, image: bytes, mime_type: str = "image/jpeg") -> str | None:
    """Розпізнавання зображення. ``None``, якщо LLM недоступний."""
    client = _get_client()
    if client is None:
        return None
    try:
        from google.genai import types  # type: ignore

        response = client.models.generate_content(
            model=VISION_MODEL,
            contents=[
                types.Part.from_bytes(data=image, mime_type=mime_type),
                prompt,
            ],
            config=types.GenerateContentConfig(temperature=0.1, max_output_tokens=400),
        )
        text = getattr(response, "text", None)
        return text.strip() if text else None
    except Exception as exc:
        log.warning("LLM: помилка vision (%s: %s) — фолбек", type(exc).__name__, exc)
        return None


def embed(texts: list[str]) -> list[list[float]] | None:
    """Ембединги для RAG. ``None``, якщо недоступно (тоді працює лексичний пошук)."""
    client = _get_client()
    if client is None or not texts:
        return None
    try:
        response = client.models.embed_content(model=EMBED_MODEL, contents=texts)
        embeddings = getattr(response, "embeddings", None)
        if not embeddings:
            return None
        return [list(item.values) for item in embeddings]
    except Exception as exc:
        log.warning("LLM: помилка embed (%s: %s)", type(exc).__name__, exc)
        return None

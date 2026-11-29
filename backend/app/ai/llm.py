"""Single LLM interface for the AI module — the only file that talks to the provider.

Hackathon gateway (LiteLLM, OpenAI-compatible) at LLM_BASE_URL:
  glm-5.3-flash        chat + function calling + JSON + vision   (main)
  deepseek-v4.1-flash  chat, no vision                           (text fallback)
  bge-m3               multilingual embeddings, 1024-d           (RAG)

GLM is a reasoning model: reasoning tokens count against max_tokens, so keep
max_tokens generous and use reasoning_effort="low" (cuts reasoning ~10x).
"""
from __future__ import annotations

import base64
import logging
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from openai import APIConnectionError, APIStatusError, APITimeoutError, OpenAI, RateLimitError

load_dotenv(Path(__file__).resolve().parents[2] / ".env")
log = logging.getLogger(__name__)

TEXT_MODEL = os.getenv("LLM_MODEL", "glm-5.3-flash")
FALLBACK_MODEL = os.getenv("LLM_FALLBACK_MODEL", "deepseek-v4.1-flash")
VISION_MODEL = os.getenv("LLM_VISION_MODEL", "glm-5.3-flash")
EMBED_MODEL = os.getenv("LLM_EMBED_MODEL", "bge-m3")
REASONING_EFFORT = os.getenv("LLM_REASONING_EFFORT", "low")
TIMEOUT_S = float(os.getenv("LLM_TIMEOUT_S", "45"))

FRIENDLY_ERROR = ("The assistant is temporarily unavailable. "
                  "Please try again in a moment or ask at the information counter.")


class LLMUnavailable(RuntimeError):
    """Provider failed (rate limit, timeout, outage) after retries and fallback."""


_client: OpenAI | None = None


def client() -> OpenAI:
    global _client
    if _client is None:
        key, url = os.getenv("LLM_API_KEY"), os.getenv("LLM_BASE_URL")
        if not key or not url:
            raise LLMUnavailable("LLM_API_KEY / LLM_BASE_URL are not set (backend/.env)")
        _client = OpenAI(api_key=key, base_url=url, timeout=TIMEOUT_S, max_retries=2)
    return _client


_RETRYABLE = (RateLimitError, APITimeoutError, APIConnectionError)


def _is_retryable(e: Exception) -> bool:
    return isinstance(e, _RETRYABLE) or (isinstance(e, APIStatusError) and e.status_code >= 500)


def chat(
    messages: list[dict],
    *,
    tools: list[dict] | None = None,
    json_mode: bool = False,
    model: str | None = None,
    max_tokens: int = 2048,
    temperature: float = 0.2,
    fallback: bool = True,
) -> Any:
    """One chat completion; returns the assistant message (`.content`, `.tool_calls`).

    On rate limit / timeout / 5xx it switches to FALLBACK_MODEL once.
    Raises LLMUnavailable when nothing worked — show FRIENDLY_ERROR to the user.
    """
    models = [model or TEXT_MODEL]
    if fallback and FALLBACK_MODEL and FALLBACK_MODEL not in models:
        models.append(FALLBACK_MODEL)

    kwargs: dict[str, Any] = {"messages": messages, "max_tokens": max_tokens, "temperature": temperature}
    if tools:
        kwargs["tools"] = tools
    if json_mode:
        kwargs["response_format"] = {"type": "json_object"}

    last: Exception | None = None
    for m in models:
        try:
            extra = {"reasoning_effort": REASONING_EFFORT} if m.startswith("glm") and REASONING_EFFORT else {}
            resp = client().chat.completions.create(model=m, **kwargs, **extra)
            msg = resp.choices[0].message
            if resp.choices[0].finish_reason == "length" and not (msg.content or msg.tool_calls):
                raise LLMUnavailable(f"{m}: max_tokens={max_tokens} used up by reasoning")
            return msg
        except Exception as e:  # noqa: BLE001 — classify below
            last = e
            if not (_is_retryable(e) or isinstance(e, LLMUnavailable)):
                raise
            log.warning("LLM %s failed (%s), %s", m, type(e).__name__,
                        "trying fallback" if m != models[-1] else "giving up")
    raise LLMUnavailable(str(last)) from last


def generate(prompt: str, *, system: str | None = None, json_mode: bool = False, **kw) -> str:
    """Text in, text out (JSON string when json_mode=True)."""
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    return chat(messages, json_mode=json_mode, **kw).content or ""


def generate_vision(prompt: str, image: bytes, *, mime: str = "image/jpeg", json_mode: bool = False) -> str:
    """Image + prompt -> text. Only VISION_MODEL can see images, so no text fallback."""
    url = f"data:{mime};base64,{base64.b64encode(image).decode()}"
    messages = [{"role": "user", "content": [
        {"type": "text", "text": prompt},
        {"type": "image_url", "image_url": {"url": url}},
    ]}]
    return chat(messages, model=VISION_MODEL, json_mode=json_mode, fallback=False).content or ""


def embed(texts: list[str], *, batch: int = 64) -> list[list[float]]:
    """Embeddings (bge-m3, multilingual) for RAG."""
    out: list[list[float]] = []
    try:
        for i in range(0, len(texts), batch):
            resp = client().embeddings.create(model=EMBED_MODEL, input=texts[i:i + batch])
            out.extend(d.embedding for d in sorted(resp.data, key=lambda d: d.index))
    except Exception as e:  # noqa: BLE001
        if _is_retryable(e) or isinstance(e, APIStatusError):
            raise LLMUnavailable(str(e)) from e
        raise
    return out


def available() -> bool:
    """True when the LLM gateway is configured (used by /health)."""
    return bool(os.getenv("LLM_API_KEY") and os.getenv("LLM_BASE_URL"))

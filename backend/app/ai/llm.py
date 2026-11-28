"""Single LLM interface — swap provider here in one place.

Flash-Lite for chat/text, Flash only for vision (free-tier limits are tiny).
"""
import os

TEXT_MODEL = os.getenv("LLM_TEXT_MODEL", "gemini-flash-lite-latest")
VISION_MODEL = os.getenv("LLM_VISION_MODEL", "gemini-flash-latest")


def generate(prompt: str, *, system: str | None = None, json_schema: dict | None = None) -> str:
    """Text generation. TODO: wire up google-genai client."""
    raise NotImplementedError


def generate_vision(prompt: str, image: bytes) -> str:
    """Vision generation. TODO: wire up google-genai client."""
    raise NotImplementedError


def embed(texts: list[str]) -> list[list[float]]:
    """Embeddings for RAG. TODO: Gemini embeddings."""
    raise NotImplementedError

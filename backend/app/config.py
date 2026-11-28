"""Конфігурація застосунку. Усі секрети — лише з .env."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# backend/app/config.py -> backend/
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"

load_dotenv(BASE_DIR / ".env")

# --- рейси ---
FLIGHT_MODE: str = os.getenv("FLIGHT_MODE", "mock").strip().lower()
AERODATABOX_KEY: str = os.getenv("AERODATABOX_KEY", "").strip()
# запасний провайдер (free-тариф лише HTTP -> тільки з бекенду)
AVIATIONSTACK_KEY: str = os.getenv("AVIATIONSTACK_KEY", "").strip()
CACHE_TTL_SECONDS: int = int(os.getenv("CACHE_TTL_SECONDS", "420"))
# збережені live-дані рейсів: кожен рейс+дата береться з API один раз (видаліть файл, щоб оновити)
FLIGHT_STORE_PATH: str = os.getenv("FLIGHT_STORE_PATH", "").strip() or str(BASE_DIR / ".cache" / "flights_live.json")

# --- квиток ---
TICKET_YEAR: int = int(os.getenv("TICKET_YEAR", "2026"))

# --- AI (Gemini) ---
GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
LLM_TEXT_MODEL: str = os.getenv("LLM_TEXT_MODEL", "gemini-flash-lite-latest").strip()
LLM_VISION_MODEL: str = os.getenv("LLM_VISION_MODEL", "gemini-flash-latest").strip()
LLM_EMBED_MODEL: str = os.getenv("LLM_EMBED_MODEL", "text-embedding-004").strip()

# --- CORS ---
CORS_ORIGINS: str = os.getenv("CORS_ORIGINS", "*").strip()


def cors_origins() -> list[str]:
    if CORS_ORIGINS == "*":
        return ["*"]
    return [o.strip() for o in CORS_ORIGINS.split(",") if o.strip()]

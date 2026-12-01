"""Конфігурація застосунку. Усі секрети — лише з .env."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# backend/app/config.py -> backend/
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"

# Пакети аеропортів (по одній теці на IATA) і статика для карти/редактора
AIRPORTS_DIR = DATA_DIR / "airports"
STATIC_DIR = BASE_DIR / "static"
WEB_DIR = BASE_DIR / "web"

load_dotenv(BASE_DIR / ".env")

# --- рейси ---
FLIGHT_MODE: str = os.getenv("FLIGHT_MODE", "mock").strip().lower()
AERODATABOX_KEY: str = os.getenv("AERODATABOX_KEY", "").strip()
# запасний провайдер (free-тариф лише HTTP -> тільки з бекенду)
AVIATIONSTACK_KEY: str = os.getenv("AVIATIONSTACK_KEY", "").strip()
CACHE_TTL_SECONDS: int = int(os.getenv("CACHE_TTL_SECONDS", "420"))
# збережені live-дані рейсів: кожен рейс+дата береться з API один раз (видаліть файл, щоб оновити)
FLIGHT_STORE_PATH: str = os.getenv("FLIGHT_STORE_PATH", "").strip() or str(BASE_DIR / ".cache" / "flights_live.json")
# карти аеропортів: зібрати пакет автоматично, коли людина в аеропорту без карти (завантажує OSM)
# аеропорти, які застосунок показує як доступні (карта, дослідження без квитка); решта — «в розробці».
# "*" — усі, для яких є пакет карти. Приклад: SUPPORTED_AIRPORTS=BUD,MAD
SUPPORTED_AIRPORTS: str = os.getenv("SUPPORTED_AIRPORTS", "BUD").strip().upper()
AUTO_BUILD_AIRPORTS: bool = os.getenv("AUTO_BUILD_AIRPORTS", "1").strip().lower() not in ("0", "false", "no")

# --- квиток ---
# порожньо = рік визначається від сьогоднішньої дати; число фіксує рік квитка (для демо)
TICKET_YEAR: int | None = int(os.getenv("TICKET_YEAR", "").strip() or 0) or None

# --- CORS ---
CORS_ORIGINS: str = os.getenv("CORS_ORIGINS", "*").strip()


def cors_origins() -> list[str]:
    if CORS_ORIGINS == "*":
        return ["*"]
    return [o.strip() for o in CORS_ORIGINS.split(",") if o.strip()]

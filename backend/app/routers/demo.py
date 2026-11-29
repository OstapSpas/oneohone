"""POST /api/demo/flight — перемикач стану рейсу для live demo.

На сцені: `curl -X POST /api/demo/flight -d '{"flight_iata":"W62269","status":"cancelled"}'`
щоб миттєво показати режим збою.

Якщо на рейс підписані push-токени (F12) — надсилаємо сповіщення.
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException

from app import config
from app.models.schemas import DemoFlightRequest, FlightStatus
from app.services import flights, push

log = logging.getLogger("demo")
router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.post("/flight", response_model=FlightStatus)
async def set_flight_state(req: DemoFlightRequest) -> FlightStatus:
    if config.FLIGHT_MODE == "live" and flights.stub_flight(req.flight_iata) is None:
        raise HTTPException(status_code=403, detail="Demo overrides are available only for configured test flights.")
    status = flights.set_demo_flight(req)
    # пуш не має ламати відповідь, навіть якщо Expo недоступний
    try:
        await push.notify_flight(status)
    except Exception:  # noqa: BLE001
        log.exception("Не вдалося надіслати push для %s", req.flight_iata)
    return status


@router.delete("/flight", response_model=dict)
async def reset_flight_state() -> dict:
    """Скинути всі демо-перемикання (між прогонами демо)."""
    return flights.clear_demo_overrides()


@router.delete("/flight/{flight_iata}", response_model=dict)
async def reset_one_flight(flight_iata: str) -> dict:
    """Скинути демо-перемикання одного рейсу — застосунок викликає, коли вибрали «on time»."""
    return flights.clear_demo_override(flight_iata)


@router.get("/flight", response_model=dict)
async def list_overrides() -> dict:
    return {
        "overrides": {
            k: v.model_dump(mode="json") for k, v in flights.demo_overrides().items()
        }
    }

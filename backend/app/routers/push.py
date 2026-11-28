"""F12 (бонус) — Expo push-сповіщення про зміну статусу рейсу."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.models.schemas import (
    FlightStatus,
    PushRegisterRequest,
    PushRegisterResponse,
    PushSendResult,
)
from app.services import flights, push

router = APIRouter(prefix="/api/push", tags=["push"])


@router.post("/register", response_model=PushRegisterResponse)
async def register(req: PushRegisterRequest) -> PushRegisterResponse:
    """Застосунок реєструє ExpoPushToken для рейсу."""
    flight = req.flight_iata.upper().strip()
    if not flight:
        raise HTTPException(status_code=400, detail="flight_iata обов'язкове")

    count = push.register(req.expo_push_token, flight)
    if count == 0:
        raise HTTPException(status_code=400, detail="expo_push_token обов'язковий")

    return PushRegisterResponse(registered=True, flight_iata=flight, watchers=count)


@router.delete("/register", response_model=dict)
async def unregister(
    expo_push_token: str = Query(...),
    flight_iata: str | None = Query(None),
) -> dict:
    remaining = push.unregister(expo_push_token, flight_iata)
    return {"registered": False, "remaining": remaining}


@router.get("/watchers", response_model=dict)
async def list_watchers() -> dict:
    """Скільки підписників на кожен рейс (для перевірки під час демо)."""
    return {"watchers": push.all_watchers()}


@router.post("/test", response_model=PushSendResult)
async def send_test(flight_iata: str = Query(...)) -> PushSendResult:
    """Надіслати пуш зараз (для перевірки на демо, ігнорує «статус не змінився»)."""
    status: FlightStatus = await flights.get_flight(flight_iata)
    result = await push.notify_flight(status, force=True)
    return PushSendResult(**{k: result[k] for k in ("sent", "failed", "tickets")})

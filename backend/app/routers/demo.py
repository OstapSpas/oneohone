"""POST /api/demo/flight — перемикач стану рейсу для live demo.

На сцені: `curl -X POST /api/demo/flight -d '{"flight_iata":"W62269","status":"cancelled"}'`
щоб миттєво показати режим збою.
"""
from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import DemoFlightRequest, FlightStatus
from app.services import flights

router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.post("/flight", response_model=FlightStatus)
async def set_flight_state(req: DemoFlightRequest) -> FlightStatus:
    return flights.set_demo_flight(req)


@router.delete("/flight", response_model=dict)
async def reset_flight_state() -> dict:
    """Скинути всі демо-перемикання (між прогонами демо)."""
    return flights.clear_demo_overrides()


@router.get("/flight", response_model=dict)
async def list_overrides() -> dict:
    return {
        "overrides": {
            k: v.model_dump(mode="json") for k, v in flights.demo_overrides().items()
        }
    }

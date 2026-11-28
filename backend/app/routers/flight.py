"""GET /api/flight/{flight_iata} — статус рейсу (live з кешем або мок)."""
from __future__ import annotations

from fastapi import APIRouter, Query

from app.models.schemas import FlightStatus
from app.services import flights

router = APIRouter(prefix="/api/flight", tags=["flight"])


@router.get("/{flight_iata}", response_model=FlightStatus)
async def get_flight(
    flight_iata: str,
    date: str | None = Query(None, description="Дата вильоту YYYY-MM-DD (необов'язково)"),
    origin: str | None = Query(None, alias="from", description="IATA вильоту з квитка (необов'язково)"),
    dest: str | None = Query(None, alias="to", description="IATA прильоту з квитка (необов'язково)"),
) -> FlightStatus:
    return await flights.get_flight(flight_iata, date, origin, dest)

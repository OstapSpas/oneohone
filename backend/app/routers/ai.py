"""AI-роутери: чат, «де я», права, скарга.

Усі обробники спроєктовані так, щоб **ніколи не повертати 500**: якщо LLM
чи зовнішні дані недоступні, відповідь деградує до детермінованого фолбеку.
"""
from fastapi import APIRouter, File, HTTPException, UploadFile

from app.ai import agent, complaint, rights, vision
from app.models.schemas import (
    ChatRequest,
    ChatResponse,
    ComplaintRequest,
    ComplaintResponse,
    LocateResponse,
    RightsResponse,
    Ticket,
)
from app.services import flights

router = APIRouter(tags=["ai"])

MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 МБ — більше не потрібно для таблички


@router.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest) -> ChatResponse:
    return agent.answer(req)


@router.post("/locate", response_model=LocateResponse)
async def locate(file: UploadFile = File(...)) -> LocateResponse:
    image = await file.read()
    if not image:
        raise HTTPException(status_code=422, detail="Порожній файл — надішліть фото таблички")
    if len(image) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Файл завеликий (максимум 8 МБ)")

    mime_type = (file.content_type or "image/jpeg").split(";")[0].strip()
    if not mime_type.startswith("image/"):
        raise HTTPException(status_code=415, detail="Очікується зображення (JPEG/PNG)")

    return vision.locate(image, mime_type=mime_type)


@router.get("/rights", response_model=RightsResponse)
async def get_rights(
    flight_iata: str,
    date: str | None = None,
    from_iata: str | None = None,
    to_iata: str | None = None,
) -> RightsResponse:
    """Права пасажира. Суму компенсації рахує код, не модель."""
    flight = None
    try:
        flight = await flights.get_flight(flight_iata, date)
    except Exception:  # не критично — права можна оцінити й без статусу
        flight = None

    ticket = None
    if from_iata and to_iata:
        ticket = Ticket(
            passenger_name="PAX",
            pnr="—",
            flight_iata=flight_iata,
            airline_iata=flight_iata[:2] if len(flight_iata) >= 2 else "XX",
            **{"from": from_iata.upper()},
            to=to_iata.upper(),
            date=date or "",
            schengen=False,
        )

    return rights.get_rights(flight_iata, flight=flight, ticket=ticket)


@router.post("/complaint", response_model=ComplaintResponse)
def write_complaint(req: ComplaintRequest) -> ComplaintResponse:
    return complaint.write_complaint(req)

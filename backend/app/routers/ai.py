"""AI routers: chat, "where am I", rights, complaint.

Handlers degrade to deterministic fallbacks instead of 500s when the LLM or external
data is unavailable. Sync handlers on purpose: FastAPI runs them in a worker thread,
so the AI code can call Backend's async services through backend_bridge.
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
)

router = APIRouter(tags=["ai"])

MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB is plenty for a sign photo


@router.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest) -> ChatResponse:
    return agent.answer(req)


@router.post("/locate", response_model=LocateResponse)
async def locate(file: UploadFile = File(...), airport: str = "BUD") -> LocateResponse:
    image = await file.read()
    if not image:
        raise HTTPException(status_code=422, detail="Порожній файл — надішліть фото таблички")
    if len(image) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Файл завеликий (максимум 8 МБ)")
    mime_type = (file.content_type or "image/jpeg").split(";")[0].strip()
    if not mime_type.startswith("image/"):
        raise HTTPException(status_code=415, detail="Очікується зображення (JPEG/PNG)")
    return vision.locate(image, mime=mime_type, airport=airport)


@router.get("/rights", response_model=RightsResponse)
def get_rights(
    flight_iata: str,
    date: str | None = None,
    from_iata: str | None = None,
    to_iata: str | None = None,
    lang: str = "en",
    prm: bool = False,
    notice_days: int | None = None,
) -> RightsResponse:
    """EU261 rights, computed by code (not the LLM). Optional: from/to (route, if the flight
    has no distance), lang (translation), prm (reduced mobility), notice_days (cancellation notice)."""
    ticket = None
    if from_iata and to_iata:
        ticket = {"from": from_iata.upper(), "to": to_iata.upper(),
                  "airline_iata": flight_iata[:2].upper(), "date": date or ""}
    try:
        return rights.get_rights(flight_iata, ticket=ticket, lang=lang, prm=prm, notice_days=notice_days)
    except rights.FlightNotFound:
        raise HTTPException(status_code=404, detail=f"Flight {flight_iata} not found")


@router.post("/complaint", response_model=ComplaintResponse)
def write_complaint(req: ComplaintRequest) -> ComplaintResponse:
    return complaint.write_complaint(req)

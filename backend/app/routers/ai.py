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


@router.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest) -> ChatResponse:
    return agent.answer(req)


@router.post("/locate", response_model=LocateResponse)
async def locate(file: UploadFile = File(...)) -> LocateResponse:
    return vision.locate(await file.read(), mime=file.content_type or "image/jpeg")


@router.get("/rights", response_model=RightsResponse)
def get_rights(flight_iata: str, lang: str = "en", prm: bool = False, notice_days: int | None = None) -> RightsResponse:
    """EU261 rights for a flight. Optional: lang (translation), prm (reduced mobility),
    notice_days (how many days before departure the cancellation was announced)."""
    try:
        return rights.get_rights(flight_iata, lang=lang, prm=prm, notice_days=notice_days)
    except rights.FlightNotFound:
        raise HTTPException(status_code=404, detail=f"Flight {flight_iata} not found")


@router.post("/complaint", response_model=ComplaintResponse)
def write_complaint(req: ComplaintRequest) -> ComplaintResponse:
    return complaint.write_complaint(req)

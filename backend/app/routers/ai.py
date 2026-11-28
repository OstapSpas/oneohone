from fastapi import APIRouter, File, UploadFile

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
def get_rights(flight_iata: str) -> RightsResponse:
    return rights.get_rights(flight_iata)


@router.post("/complaint", response_model=ComplaintResponse)
def write_complaint(req: ComplaintRequest) -> ComplaintResponse:
    return complaint.write_complaint(req)

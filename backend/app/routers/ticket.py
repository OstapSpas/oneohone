"""POST /api/ticket/parse — фото/PDF або сирий BCBP-рядок -> Ticket."""
from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException, Request, UploadFile

from app.models.schemas import Ticket, TicketParseRaw
from app.services import bcbp, flights

log = logging.getLogger("ticket")
router = APIRouter(prefix="/api/ticket", tags=["ticket"])


def _remember(ticket: Ticket) -> Ticket:
    """Маршрут із квитка стає маршрутом рейсу для /api/flight, AI і rights."""
    flights.remember_route(ticket.flight_iata, ticket.from_, ticket.to)
    return ticket


@router.post("/parse", response_model=Ticket, response_model_by_alias=True)
async def parse_ticket(request: Request) -> Ticket:
    return _remember(await _parse_ticket(request))


async def _parse_ticket(request: Request) -> Ticket:
    """Приймає АБО multipart з полем `file`, АБО JSON `{"raw": "M1..."}`.

    Контракт README дозволяє обидва варіанти, тому розрізняємо за Content-Type.
    """
    content_type = (request.headers.get("content-type") or "").lower()

    # --- JSON: {raw: "M1..."} ---
    if "application/json" in content_type:
        try:
            payload = await request.json()
        except ValueError:
            raise HTTPException(status_code=400, detail="Некоректний JSON") from None

        raw = (payload or {}).get("raw", "")
        if not raw:
            raise HTTPException(status_code=400, detail="Поле 'raw' обов'язкове")
        try:
            return bcbp.parse_bcbp(raw)
        except bcbp.BCBPError as exc:
            # фолбек за контрактом: віддаємо те, що змогли, і 400 з поясненням
            raise HTTPException(status_code=422, detail=str(exc)) from None

    # --- multipart: file ---
    form = await request.form()
    upload = form.get("file")
    if upload is None:
        raise HTTPException(
            status_code=400,
            detail="Очікується multipart з полем 'file' (фото/PDF) або JSON {'raw': '...'}",
        )

    if isinstance(upload, UploadFile) or hasattr(upload, "read"):
        blob = await upload.read()
    elif isinstance(upload, (bytes, bytearray)):
        blob = bytes(upload)
    else:  # поле надіслали як текст (сирий BCBP)
        try:
            return bcbp.parse_bcbp(str(upload))
        except bcbp.BCBPError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None

    if not blob:
        raise HTTPException(status_code=400, detail="Порожній файл")

    try:
        return bcbp.parse_file(blob)
    except bcbp.BCBPError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except Exception as exc:  # noqa: BLE001 — не маємо падати 500 на сцені
        log.exception("Помилка парсингу квитка")
        raise HTTPException(
            status_code=422,
            detail=f"Не вдалося обробити файл: {exc}. Спробуйте інше фото або введіть рейс вручну.",
        ) from None


@router.post("/parse-raw", response_model=Ticket, response_model_by_alias=True)
async def parse_raw(payload: TicketParseRaw) -> Ticket:
    """Зручний alias для тестів: тіло {"raw": "M1..."} без Content-Type-магії."""
    try:
        return _remember(bcbp.parse_bcbp(payload.raw))
    except bcbp.BCBPError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

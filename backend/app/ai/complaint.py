"""Complaint letter to the airline. Amount is filled by code, LLM only polishes."""
from app.models.schemas import ComplaintRequest, ComplaintResponse

AIRLINE_COMPLAINT_EMAILS: dict[str, str] = {}  # TODO: W6, FR, LO, LH, ...


def write_complaint(req: ComplaintRequest) -> ComplaintResponse:
    f = req.flight
    return ComplaintResponse(
        subject=f"(stub) EU261 claim – flight {f.flight_iata}",
        body="(stub) Dear Sir or Madam, ...",
        to_email=AIRLINE_COMPLAINT_EMAILS.get(req.ticket.airline_iata),
    )

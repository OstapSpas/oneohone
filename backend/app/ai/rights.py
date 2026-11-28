"""EU261 rights — computed deterministically in code, NOT by the LLM."""
from app.models.schemas import RightsResponse, Source

EU261_URL = "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32004R0261"


def compensation_eur(distance_km: float, intra_eu: bool) -> int:
    """EU261 Art. 7."""
    if distance_km <= 1500:
        return 250
    if intra_eu or distance_km <= 3500:
        return 400
    return 600


def get_rights(flight_iata: str) -> RightsResponse:
    # TODO: fetch flight (status, delay, distance_km) from Back flight service
    return RightsResponse(
        summary="(stub) You may be entitled to compensation and care.",
        compensation_eur=250,
        care=["Meals and refreshments", "Two phone calls or emails"],
        conditions=["Extraordinary circumstances may exclude compensation"],
        sources=[Source(title="EU 261/2004, Art. 7", url=EU261_URL)],
    )

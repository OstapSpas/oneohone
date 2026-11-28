"""Chat agent with function calling. Stub returns a fixed answer for the frontend."""
from app.models.schemas import ChatRequest, ChatResponse, ShowRouteAction, Source


def answer(req: ChatRequest) -> ChatResponse:
    # TODO: system prompt with context + tools (get_flight, find_places, route_to,
    # search_knowledge, get_rights, find_hotels, write_complaint)
    return ChatResponse(
        answer="(stub) The AI agent is not connected yet. Please ask at the information counter.",
        sources=[Source(title="Budapest Airport – Facilities",
                        url="https://www.bud.hu/en/practical-experience/useful-tips/services-facilities/facilities")],
        confidence="low",
        actions=[ShowRouteAction(to_place_id="info_skycourt")],
    )

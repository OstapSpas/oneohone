"""Chat agent with function calling. Stub returns a fixed answer for the frontend."""
from app.models.schemas import ChatRequest, ChatResponse, ShowRouteAction, Source


def answer(req: ChatRequest) -> ChatResponse:
    # TODO: system prompt with context + tools (get_flight, find_places, route_to,
    # search_knowledge, get_rights, find_hotels, write_complaint)
    return ChatResponse(
        answer="(stub) The pharmacy is landside in Terminal 2A, next to the security check, open 07:00–21:00.",
        sources=[Source(title="Budapest Airport – Services", url="https://www.bud.hu")],
        confidence="medium",
        actions=[ShowRouteAction(to_place_id="pharmacy")],
    )

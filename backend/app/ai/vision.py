"""'Where am I?' — read sign text from photo, fuzzy-match to known sign nodes."""
from app.models.schemas import LocateResponse

# TODO: get from Front 2 / Back: [{node_id, expected_texts: [...]}]
SIGN_NODES: list[dict] = []


def locate(image: bytes) -> LocateResponse:
    # TODO: llm.generate_vision -> {texts: [...]} -> rapidfuzz match against SIGN_NODES
    return LocateResponse(node_id="n_gate_a12", read_text="A12", confidence="medium")

"""'Where am I?' — read sign text from photo, fuzzy-match to known sign nodes."""
from app.models.schemas import LocateResponse
from app.services import data


def sign_nodes() -> list[dict]:
    """Таблички з backend/data/signs.json: [{node_id, expected_texts}]."""
    return data.signs()


# сумісність: раніше це був порожній список-заглушка
SIGN_NODES: list[dict] = []


def locate(image: bytes) -> LocateResponse:
    # TODO: llm.generate_vision -> {texts: [...]} -> rapidfuzz match against sign_nodes()
    # Поки заглушка: повертаємо реальний вузол графа, щоб фронт не ламався.
    return LocateResponse(node_id="gate_a2", read_text="A2", confidence="low")

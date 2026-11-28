"""Knowledge base over app/ai/knowledge/*.md (each doc has title + url)."""
from pathlib import Path

KNOWLEDGE_DIR = Path(__file__).parent / "knowledge"


def retrieve(query: str, k: int = 4) -> list[dict]:
    """Return [{text, title, url, score}]. TODO: chunk ~500 tokens + embeddings."""
    return []

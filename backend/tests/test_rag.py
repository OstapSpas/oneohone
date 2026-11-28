"""Retrieval sanity checks for the demo test questions (task/ai.md)."""
import pytest

from app.ai.rag import load_chunks, retrieve


def titles(query, k=3):
    return [r["title"] for r in retrieve(query, k)]


def test_corpus_loaded_with_sources():
    chunks = load_chunks()
    assert len(chunks) > 100
    assert all(c.title and c.url.startswith("https://") for c in chunks)


def test_result_shape():
    r = retrieve("liquids", k=2)
    assert len(r) == 2
    assert set(r[0]) == {"text", "title", "url", "score"}


@pytest.mark.parametrize("query, expected", [
    ("How much liquid can I take?", "Security screening"),
    ("Where can I leave my luggage?", "aggage storage"),
    ("wifi", "WI-FI"),
    ("baby nursing room", "Nursing rooms"),
    ("first aid doctor unwell", "Medical room"),
    ("information desk", "Information counter"),
    ("flight cancelled compensation", "Article 7"),
    ("right to care meals hotel delay", "Article 9"),
    ("wheelchair assistance at the airport", "reduced mobility"),
])
def test_top3_contains(query, expected):
    assert any(expected in t for t in titles(query)), titles(query)


def test_liquid_rule_in_top2():
    assert any("100 ml" in r["text"] for r in retrieve("How much liquid can I take?", 2))


def test_no_data_scores_low():
    # bud.hu does not list a pharmacy -> agent must answer "not found" (low confidence)
    top = retrieve("pharmacy", k=1)[0]["score"]
    assert top < retrieve("baggage storage", k=1)[0]["score"]

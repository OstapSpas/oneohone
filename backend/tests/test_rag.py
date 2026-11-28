"""Retrieval sanity checks for the demo test questions (task/ai.md).

BM25 tests run offline; hybrid tests call the embedding API and are skipped without a key.
"""
import os

import pytest

from app.ai import llm  # noqa: F401  (loads backend/.env)
from app.ai.rag import load_chunks, retrieve

needs_api = pytest.mark.skipif(not os.getenv("LLM_API_KEY"), reason="LLM_API_KEY not set")


def titles(query, k=3, mode="bm25"):
    return [r["title"] for r in retrieve(query, k, mode=mode)]


def test_corpus_loaded_with_sources():
    chunks = load_chunks()
    assert len(chunks) > 100
    assert all(c.title and c.url.startswith("https://") for c in chunks)


def test_result_shape():
    r = retrieve("liquids", k=2, mode="bm25")
    assert len(r) == 2
    assert set(r[0]) == {"text", "title", "url", "score", "similarity"}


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
    assert any("100 ml" in r["text"] for r in retrieve("How much liquid can I take?", 2, mode="bm25"))


def test_no_data_scores_low():
    # bud.hu does not list a pharmacy -> agent must answer "not found" (low confidence)
    top = retrieve("pharmacy", k=1, mode="bm25")[0]["score"]
    assert top < retrieve("baggage storage", k=1, mode="bm25")[0]["score"]


@needs_api
@pytest.mark.parametrize("query, expected", [
    ("Де поїсти біля мого гейта?", "Restaurants"),
    ("Скільки рідини можна взяти в літак?", "liquids"),
    ("Мій рейс скасували — що мені належить?", "cancellation"),
    ("Where can I leave my luggage?", "Baggage storage"),
])
def test_hybrid_multilingual(query, expected):
    assert any(expected.lower() in t.lower() for t in titles(query, mode="hybrid")), titles(query, mode="hybrid")


@needs_api
def test_off_topic_has_low_similarity():
    off = retrieve("What's the weather in Paris tomorrow?", 1)[0]["similarity"]
    on = retrieve("How much liquid can I take in hand baggage?", 1)[0]["similarity"]
    assert off < 0.5 < on

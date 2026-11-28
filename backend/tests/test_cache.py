"""Answer cache: hits, context-sensitive keys, demo file, no outage caching (offline)."""
import json
from types import SimpleNamespace as NS

from app.ai import agent, cache, llm, mocks
from app.ai import backend_bridge as back
from app.ai.prompts import NUDGE_TOOLS
from app.models.schemas import ChatRequest


def fake(monkeypatch, answers):
    calls = []

    last = {}

    def chat(messages, **kw):
        if messages[-1].get("content") == NUDGE_TOOLS:   # repeat the tool-less answer
            a = last["a"]
            return NS(content=json.dumps({"answer": a, "source_ids": [], "confidence": "low"}), tool_calls=None)
        calls.append(1)
        a = answers.pop(0)
        last["a"] = a
        if isinstance(a, Exception):
            raise a
        return NS(content=json.dumps({"answer": a, "source_ids": [], "confidence": "low"}), tool_calls=None)
    monkeypatch.setattr(llm, "chat", chat)
    return calls


def ask(msg, **kw):
    return agent.answer(ChatRequest(message=msg, **kw))


def test_repeat_question_hits_cache(monkeypatch):
    calls = fake(monkeypatch, ["first"])
    assert ask("Where is the pharmacy?").answer == "first"
    assert ask("  where is the PHARMACY  ").answer == "first"   # normalized
    assert len(calls) == 1


def test_context_changes_key(monkeypatch):
    calls = fake(monkeypatch, ["en", "uk", "wheelchair"])
    ask("help", lang="en")
    ask("help", lang="uk")
    ask("help", lang="en", needs=["wheelchair"])
    assert len(calls) == 3


def test_flight_cancellation_invalidates(monkeypatch):
    ticket = {"passenger_name": "A/B", "pnr": "X", "flight_iata": "W62269", "airline_iata": "W6",
              "from": "BUD", "to": "LTN", "date": "2026-11-28", "schengen": False}
    calls = fake(monkeypatch, ["on time", "cancelled"])
    try:
        assert ask("status?", ticket=ticket).answer == "on time"
        back.set_demo_flight("W62269", status="cancelled")
        assert ask("status?", ticket=ticket).answer == "cancelled"
        assert len(calls) == 2
    finally:
        back.clear_demo()


def test_outage_not_cached(monkeypatch):
    calls = fake(monkeypatch, [llm.LLMUnavailable("429"), "ok now"])
    assert ask("hi").confidence == "low"
    assert ask("hi").answer == "ok now"
    assert len(calls) == 2


def test_demo_file_record_and_replay(monkeypatch, tmp_path):
    monkeypatch.setattr(cache, "DEMO_FILE", tmp_path / "demo.json")
    monkeypatch.setattr(cache, "_demo", None)
    monkeypatch.setenv("DEMO_RECORD", "1")
    fake(monkeypatch, ["recorded"])
    ask("demo question")
    assert "recorded" in (tmp_path / "demo.json").read_text()

    # new process: memory empty, LLM down, DEMO_MODE on -> answer from file
    cache.clear_memory()
    monkeypatch.delenv("DEMO_RECORD")
    monkeypatch.setenv("DEMO_MODE", "1")
    monkeypatch.setattr(cache, "_demo", None)
    fake(monkeypatch, [llm.LLMUnavailable("down")])
    assert ask("demo question").answer == "recorded"


def test_answer_with_flight_times_expires_when_times_change(monkeypatch):
    from types import SimpleNamespace as NS2
    flight = {"flight_iata": "W62269", "status": "scheduled", "gate": "B3", "delay_min": 0,
              "scheduled_dep": "T1", "boarding_start": "B1"}
    monkeypatch.setattr(back, "get_flight", lambda code, date=None, **kw: dict(flight))
    replies = iter([
        NS2(content=None, tool_calls=[NS2(id="c1", function=NS2(name="get_flight", arguments='{"flight_iata": "W62269"}'))]),
        NS2(content=json.dumps({"answer": "Boarding B1", "source_ids": ["S1"], "confidence": "medium"}), tool_calls=None),
        NS2(content=None, tool_calls=[NS2(id="c2", function=NS2(name="get_flight", arguments='{"flight_iata": "W62269"}'))]),
        NS2(content=json.dumps({"answer": "Boarding B2", "source_ids": ["S1"], "confidence": "medium"}), tool_calls=None),
    ])
    monkeypatch.setattr(llm, "chat", lambda messages, **kw: next(replies))
    ticket = {"passenger_name": "A/B", "pnr": "X", "flight_iata": "W62269", "airline_iata": "W6",
              "from": "BUD", "to": "LTN", "date": "2026-11-28", "schengen": False}
    assert ask("when is boarding?", ticket=ticket).answer == "Boarding B1"
    assert ask("when is boarding?", ticket=ticket).answer == "Boarding B1"      # same times: cached
    flight.update(scheduled_dep="T2", boarding_start="B2")
    assert ask("when is boarding?", ticket=ticket).answer == "Boarding B2"      # times moved: fresh

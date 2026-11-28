"""Agent loop and guard-rails with a scripted fake LLM (offline)."""
import json
from types import SimpleNamespace as NS

import pytest
from fastapi.testclient import TestClient

from app.ai import agent, llm, mocks
from app.ai import backend_bridge as back
from app.ai.prompts import NUDGE_TOOLS
from app.main import app
from app.models.schemas import ChatRequest


def tool_call(name, args, id_="c1"):
    return NS(content=None, tool_calls=[NS(id=id_, function=NS(name=name, arguments=json.dumps(args)))])


def final(**kw):
    return NS(content=json.dumps(kw), tool_calls=None)


@pytest.fixture
def script(monkeypatch):
    """Feed the agent a fixed sequence of model replies; record what it sent."""
    sent = []

    def install(*replies):
        it = iter(replies)

        last = {}

        def fake_chat(messages, **kw):
            sent.append([dict(m) for m in messages])
            if messages[-1].get("content") == NUDGE_TOOLS:  # model repeats its tool-less answer
                return last["r"]
            r = next(it)
            last["r"] = r
            if isinstance(r, Exception):
                raise r
            return r
        monkeypatch.setattr(llm, "chat", fake_chat)
        return sent
    return install


def ask(msg="hi", **kw):
    return agent.answer(ChatRequest(message=msg, **kw))


def test_knowledge_answer_maps_sources(script):
    script(tool_call("search_knowledge", {"query": "liquids"}),
           final(answer="Max 100 ml.", source_ids=["S1"], confidence="high"))
    r = ask("How much liquid?")
    assert r.answer == "Max 100 ml." and r.confidence == "high"
    assert r.sources and r.sources[0].url.startswith("https://")


def test_invented_source_ids_are_dropped_and_confidence_low(script):
    script(final(answer="Trust me.", source_ids=["S9"], confidence="high"))
    r = ask()
    assert r.sources == [] and r.confidence == "low"
    assert r.actions[0].type == "show_route" and r.actions[0].to_place_id == back.info_place_id()


def test_opening_hours_cap_confidence_at_medium(script):
    script(tool_call("find_places", {"category": "cafe"}),
           final(answer="Cafe X is open.", source_ids=["S1"], confidence="high"))
    r = ask("coffee?")
    assert r.confidence == "medium"
    assert any(a.type == "show_places" for a in r.actions)


def test_route_tool_creates_show_route_action(script):
    script(tool_call("find_places", {"category": "luggage_storage"}),
           tool_call("route_to", {"place_id": "luggage_storage"}, "c2"),
           final(answer="Go there.", source_ids=["S1"], confidence="medium"))
    r = ask("luggage?", needs=["wheelchair"])
    assert {"type": "show_route", "to_place_id": "luggage_storage"} in [a.model_dump() for a in r.actions]


def test_cancelled_flight_opens_disruption_screen(script):
    back.set_demo_flight("W62269", status="cancelled")
    try:
        script(tool_call("get_flight", {"flight_iata": "W62269"}),
               final(answer="Cancelled.", source_ids=["S1"], confidence="high"))
        r = ask("status?")
        assert {"type": "open_screen", "screen": "disruption"} in [a.model_dump() for a in r.actions]
        assert r.confidence == "medium"  # mock flight data is never "high"
    finally:
        back.clear_demo()


def test_tool_error_is_returned_to_model_not_raised(script):
    sent = script(tool_call("route_to", {"place_id": "nope"}),
                  final(answer="Sorry.", source_ids=[], confidence="low"))
    ask()
    tool_msg = sent[1][-1]
    assert tool_msg["role"] == "tool" and "Unknown place_id" in tool_msg["content"]


def test_plain_text_reply_gets_reformatted(script):
    script(NS(content="Just text", tool_calls=None),
           final(answer="Formatted.", source_ids=[], confidence="low"))
    assert ask().answer == "Formatted."


def test_llm_outage_returns_friendly_error(script):
    script(llm.LLMUnavailable("429"))
    r = ask(lang="uk")
    assert r.confidence == "low" and "недоступний" in r.answer


def test_prompt_has_context_but_no_pnr(script):
    sent = script(final(answer="ok", source_ids=[], confidence="low"))
    ticket = {"passenger_name": "DOE/JOHN", "pnr": "ABC123", "flight_iata": "W62269", "airline_iata": "W6",
              "from": "BUD", "to": "LTN", "date": "2026-11-28", "schengen": False}
    ask(ticket=ticket, needs=["wheelchair"], location_node="gate_a12")
    system = sent[0][0]["content"]
    assert "W62269" in system and "wheelchair" in system and "gate_a12" in system
    assert "ABC123" not in system and "DOE" not in system


def test_history_is_truncated(script):
    sent = script(final(answer="ok", source_ids=[], confidence="low"))
    hist = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"m{i}"} for i in range(20)]
    ask(history=hist)
    assert len(sent[0]) == 1 + agent.MAX_HISTORY + 1


def test_chat_endpoint(script):
    script(final(answer="ok", source_ids=[], confidence="low"))
    r = TestClient(app).post("/api/chat", json={"message": "hi"})
    assert r.status_code == 200 and set(r.json()) == {"answer", "sources", "confidence", "actions"}


def test_rights_amount_always_cites_articles(script):
    back.set_demo_flight("W62269", status="cancelled")
    try:
        script(tool_call("get_rights", {"flight_iata": "W62269"}),
               final(answer="You may be entitled to €250.", source_ids=[], confidence="high"))
        r = ask("rights?")
        titles = [s.title for s in r.sources]
        assert any("Article 7" in t for t in titles) and r.confidence == "high"
    finally:
        back.clear_demo()


def test_complaint_tool_does_not_leak_pnr_to_llm(script, monkeypatch):
    from app.ai import complaint
    monkeypatch.setattr(complaint, "polish", lambda s, b, e, **k: (s, b, e))
    sent = script(tool_call("write_complaint", {"details": "cancelled"}),
                  final(answer="Your letter is ready.", source_ids=[], confidence="low"))
    ticket = {"passenger_name": "DOE/JOHN", "pnr": "ZX9Q7K", "flight_iata": "W62269", "airline_iata": "W6",
              "from": "BUD", "to": "LTN", "date": "2026-11-28", "schengen": False}
    flight = {"flight_iata": "W62269", "status": "cancelled", "scheduled_dep": "2026-11-28T16:20:00+01:00",
              "source": "mock", "updated_at": "x"}
    ask("write a complaint", ticket=ticket, flight=flight)
    everything = json.dumps(sent, default=str)
    assert "ZX9Q7K" not in everything and "John" not in everything


def test_toolless_answer_gets_one_nudge_to_fetch_sources(script):
    sent = script(final(answer="From memory.", source_ids=[], confidence="low"),  # 1st: no tools
                  # after the nudge the fixture repeats; emulate a real model fetching instead:
                  )
    ask("Where can I eat?")
    assert any(m.get("content") == NUDGE_TOOLS for m in sent[-1])

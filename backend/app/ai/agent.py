"""Chat agent: LLM with function calling over Backend functions + RAG -> ChatResponse.

Flow: system prompt (context) + last messages -> model calls tools -> model returns JSON
{answer, source_ids, confidence, show_route_place_id} -> server maps source ids to real
sources, derives actions from tool results and sanity-checks confidence.
"""
from __future__ import annotations

import json
import logging
import os
import re

from app.ai import backend_bridge as back
from app.ai import cache, llm
from app import config
from app.ai.prompts import (FRIENDLY_ERROR, NUDGE_TOOLS, REFORMAT_PROMPT, build_system_prompt, has_airport_data,
                            passenger_airport)
from app.ai.tools import TOOL_SPECS, ToolContext, run_tool
from app.services import airport_graph as ag
from app.models.schemas import ChatRequest, ChatResponse, Source

log = logging.getLogger(__name__)

MAX_HISTORY = 6
MAX_TOOL_ROUNDS = 5
STALE_KINDS = {"place", "flight", "hotel"}  # sources whose data may be outdated -> at most "medium"


def _plain(x):
    return x.model_dump(by_alias=True) if hasattr(x, "model_dump") else x


def _parse_final(content: str | None) -> dict | None:
    if not content:
        return None
    m = re.search(r"\{.*\}", content, re.S)
    if not m:
        return None
    try:
        data = json.loads(m.group(0))
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) and isinstance(data.get("answer"), str) else None


def _assistant_msg(msg) -> dict:
    return {"role": "assistant", "content": msg.content or "",
            "tool_calls": [{"id": tc.id, "type": "function",
                            "function": {"name": tc.function.name, "arguments": tc.function.arguments}}
                           for tc in msg.tool_calls]}


def _run_loop(messages: list[dict], ctx: ToolContext) -> dict:
    nudged = False
    for _ in range(MAX_TOOL_ROUNDS):
        msg = llm.chat(messages, tools=TOOL_SPECS, max_tokens=4096)
        if msg.tool_calls:
            messages.append(_assistant_msg(msg))
            for tc in msg.tool_calls:
                messages.append({"role": "tool", "tool_call_id": tc.id,
                                 "content": run_tool(ctx, tc.function.name, tc.function.arguments)})
            continue
        final = _parse_final(msg.content)
        if final and final.get("off_topic") is True:
            return final  # refusal (off-topic / confidential): nothing to look up
        if final and not ctx.calls and not nudged:
            # answered from memory / chat history: ask once to fetch real sources
            nudged = True
            messages += [{"role": "assistant", "content": msg.content}, {"role": "user", "content": NUDGE_TOOLS}]
            continue
        if final:
            return final
        if msg.content:  # plain text answer: keep it, ask for the JSON wrapper
            messages.append({"role": "assistant", "content": msg.content})
        break
    messages.append({"role": "user", "content": REFORMAT_PROMPT})
    final = _parse_final(llm.chat(messages, json_mode=True, max_tokens=2048).content)
    if not final:
        raise llm.LLMUnavailable("model did not return a valid final answer")
    return final


_SECRET_SETTINGS = ("LLM_API_KEY", "AERODATABOX_KEY", "AVIATIONSTACK_KEY")


def _redact_secrets(text: str) -> str:
    """Last line of defence: the model never sees the keys, but never let one reach a passenger."""
    for name in _SECRET_SETTINGS:
        for value in (os.getenv(name, ""), getattr(config, name, "")):
            value = str(value or "").strip()
            if len(value) >= 8 and value in text:
                text = text.replace(value, "[hidden]")
    return text


def _build_response(final: dict, ctx: ToolContext, *, airport_data: bool = True) -> ChatResponse:
    answer_text = _redact_secrets(final["answer"].strip())
    if final.get("off_topic") is True:
        # refusal: no sources, no info-counter route, no screens opened
        return ChatResponse(answer=answer_text, sources=[], confidence="low", actions=[])

    ids = [i for i in dict.fromkeys(final.get("source_ids") or []) if i in ctx.sources]
    if "€" in final.get("answer", "") and ctx.rights_source_ids:
        # amounts come from the deterministic rights calculation: always show its articles
        ids += [i for i in ctx.rights_source_ids if i not in ids]
    cited = [ctx.sources[i] for i in ids]
    sources = [Source(title=s["title"], url=s["url"]) for s in cited]

    confidence = final.get("confidence") if final.get("confidence") in ("high", "medium", "low") else "low"
    if not sources:
        confidence = "low"
    elif confidence == "high" and any(s["kind"] in STALE_KINDS for s in cited):
        confidence = "medium"
    if confidence == "high" and any(s["kind"] == "flight" and "mock" in s["title"] for s in cited):
        confidence = "medium"

    actions = list(ctx.actions)
    want = final.get("show_route_place_id") if airport_data else None
    if confidence == "low" and not want and airport_data:
        want = back.info_place_id()
    if want and (want in ctx.places or back.get_place(want)):
        route = {"type": "show_route", "to_place_id": want}
        if route not in actions:
            actions.insert(0, route)

    return ChatResponse(answer=answer_text, sources=sources, confidence=confidence, actions=actions)


def _error_response(lang: str, airport_data: bool = True) -> ChatResponse:
    actions = [{"type": "show_route", "to_place_id": back.info_place_id()}] if airport_data else []
    return ChatResponse(answer=FRIENDLY_ERROR.get(lang, FRIENDLY_ERROR["en"]), sources=[], confidence="low",
                        actions=actions)


def _live_flight(req: ChatRequest) -> dict | None:
    code = (req.flight.flight_iata if req.flight else None) or (req.ticket.flight_iata if req.ticket else None)
    if not code:
        return None
    try:
        return back.get_flight(code, ticket=_plain(req.ticket))
    except Exception:  # noqa: BLE001 — cache key only; never fail the chat because of it
        return None


def _flight_sig(f: dict | None) -> str | None:
    return f"{f.get('scheduled_dep')}|{f.get('boarding_start')}|{f.get('estimated_dep')}" if f else None


def answer(req: ChatRequest) -> ChatResponse:
    live = _live_flight(req)
    key = cache.chat_key(req, live)
    hit = cache.get(key)
    if hit is not None:
        # an answer that quoted flight times is only valid for those times
        if hit.get("flight_sig") in (None, _flight_sig(live)):
            return ChatResponse(**hit["resp"])
    resp, ctx = _answer(req)
    if resp.answer not in FRIENDLY_ERROR.values():  # never cache an outage message
        sig = _flight_sig(live) if "get_flight" in ctx.calls else None
        cache.put(key, {"resp": resp.model_dump(), "flight_sig": sig}, label=f"chat: {req.message[:80]}")
    return resp


def _answer(req: ChatRequest) -> tuple[ChatResponse, ToolContext]:
    ctx = ToolContext(
        ticket=_plain(req.ticket), flight=_plain(req.flight), location_node=req.location_node,
        needs=list(req.needs), lang=req.lang,
    )
    airport = passenger_airport(ctx.ticket, req.airport)
    ctx.airport = airport
    system = build_system_prompt(
        ticket=ctx.ticket, flight=ctx.flight, location=back.node_name(req.location_node),
        needs=ctx.needs, lang=req.lang, wheelchair=ctx.wheelchair, info_place_id=back.info_place_id(),
        airport=airport, airport_name=back.airport_name(airport),
        map_only=not has_airport_data(airport) and ag.package_available(airport),
    )
    messages = [{"role": "system", "content": system}]
    messages += [{"role": m.role, "content": m.content} for m in req.history[-MAX_HISTORY:]]
    messages.append({"role": "user", "content": req.message})

    try:
        final = _run_loop(messages, ctx)
    except Exception as e:  # noqa: BLE001 — any provider error -> friendly message, never a 500
        log.warning("chat failed: %s", e)
        return _error_response(req.lang, has_airport_data(airport)), ctx
    log.info("chat tools=%s sources=%d", ctx.calls, len(ctx.sources))
    return _build_response(final, ctx, airport_data=has_airport_data(airport)), ctx

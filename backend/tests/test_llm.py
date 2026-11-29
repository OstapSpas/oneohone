"""Live checks against the hackathon gateway (skipped without LLM_API_KEY)."""
import base64
import json
import os
import struct
import zlib

import pytest

from app.ai import llm

pytestmark = pytest.mark.skipif(not os.getenv("LLM_API_KEY"), reason="LLM_API_KEY not set")


def _png(w=48, h=24, rgb=b"\x00\x00\xff"):
    raw = b"".join(b"\x00" + rgb * w for _ in range(h))
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))  # noqa: E731
    return (b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b""))


def test_generate_text():
    assert "4" in llm.generate("What is 2+2? Answer with the number only.")


def test_json_mode():
    out = json.loads(llm.generate('Return {"ok": true} as JSON.', json_mode=True))
    assert out.get("ok") is True


def test_tool_call():
    tools = [{"type": "function", "function": {
        "name": "get_flight", "description": "Get flight status",
        "parameters": {"type": "object", "properties": {"flight_iata": {"type": "string"}},
                       "required": ["flight_iata"]}}}]
    msg = llm.chat([{"role": "user", "content": "Status of flight W62269?"}], tools=tools)
    assert msg.tool_calls and msg.tool_calls[0].function.name == "get_flight"
    assert json.loads(msg.tool_calls[0].function.arguments)["flight_iata"] == "W62269"


def test_vision():
    out = llm.generate_vision("What colour is this image? One word.", _png(), mime="image/png")
    assert "blue" in out.lower()


def test_embed():
    v = llm.embed(["де аптека?", "where is the pharmacy?"])
    assert len(v) == 2 and len(v[0]) == 1024

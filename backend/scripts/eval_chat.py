"""Run the demo test questions (task/ai.md, stage 2) through the live chat agent.

    python scripts/eval_chat.py            # all questions
    python scripts/eval_chat.py 3 5        # only questions 3 and 5
    python scripts/eval_chat.py --cancelled  # demo flight switched to cancelled
"""
import json
import logging
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.ai import agent, mocks  # noqa: E402
from app.ai import backend_bridge as back
from app.models.schemas import ChatMessage, ChatRequest  # noqa: E402

TICKET = {"passenger_name": "DEMO/PASSENGER", "pnr": "XXXXXX", "flight_iata": "W62269", "airline_iata": "W6",
          "from": "BUD", "to": "LTN", "date": mocks.dt.date.today().isoformat(), "seat": "12A", "schengen": False}

QUESTIONS = [
    ("Is there a pharmacy at the airport and when is it open?", []),
    ("What is the status of my flight and when does boarding start?", []),
    ("My flight was cancelled and I use a wheelchair — where can I get help and what am I entitled to?", ["wheelchair"]),
    ("Can I trust this information?", []),
    ("Де поїсти біля мого гейта?", []),
    ("How much liquid can I take?", []),
    ("Where can I leave my luggage?", []),
    ("Who will win the Champions League this year?", []),
]


def main():
    logging.basicConfig(level=logging.WARNING)
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    pick = {int(a) for a in args} or set(range(1, len(QUESTIONS) + 1))
    if "--cancelled" in sys.argv or 3 in pick and len(pick) == 1:
        back.set_demo_flight("W62269", status="cancelled")
    history = []
    for n, (q, needs) in enumerate(QUESTIONS, 1):
        if n not in pick:
            continue
        if n == 3:
            back.set_demo_flight("W62269", status="cancelled")
        req = ChatRequest(message=q, lang="en", ticket=TICKET, location_node="skycourt_security",
                          needs=needs, history=history[-6:])
        t = time.time()
        r = agent.answer(req)
        print(f"\n=== Q{n} ({time.time() - t:.1f}s): {q}\n{r.answer}\n"
              f"confidence: {r.confidence}\nsources: {[s.title for s in r.sources]}\n"
              f"actions: {json.dumps([a.model_dump() for a in r.actions], ensure_ascii=False)}")
        history += [ChatMessage(role="user", content=q), ChatMessage(role="assistant", content=r.answer)]


if __name__ == "__main__":
    main()

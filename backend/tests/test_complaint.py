"""Complaint letter: amounts by code, no personal data to the LLM, safe fallbacks (offline)."""
import json

import pytest
from fastapi.testclient import TestClient

from app.ai import complaint, llm
from app.main import app
from app.models.schemas import ComplaintRequest

TICKET = {"passenger_name": "DOE/JOHN MR", "pnr": "ZX9Q7K", "flight_iata": "W62269", "airline_iata": "W6",
          "from": "BUD", "to": "LTN", "date": "2026-11-28", "seat": "12A", "schengen": False}


def req(status="cancelled", delay=None, to="LTN", details=None, **kw):
    f = {"flight_iata": "W62269", "status": status, "delay_min": delay, "scheduled_dep": "2026-11-28T16:20:00+01:00",
         "source": "mock", "updated_at": "2026-11-28T16:00:00+01:00"}
    return ComplaintRequest(ticket={**TICKET, "to": to}, flight=f, details=details, **kw)


@pytest.fixture
def fake_llm(monkeypatch):
    seen = []

    def install(reply):
        def gen(prompt, **kw):
            seen.append(prompt)
            if isinstance(reply, Exception):
                raise reply
            return reply(prompt) if callable(reply) else reply
        monkeypatch.setattr(llm, "generate", gen)
        return seen
    return install


def echo_polish(prompt):
    """A well-behaved 'LLM': returns the draft unchanged (minus the description marker)."""
    subj = prompt.split("Draft subject: ")[1].split("\n")[0]
    body = prompt.split("Draft body:\n")[1].split("\n\nExplanation (English): ")[0]
    expl = prompt.split("Explanation (English): ")[1]
    return json.dumps({"subject": subj, "body": body.replace("[PASSENGER DESCRIPTION]\n", ""), "explanation": expl})


def test_name_formatting():
    assert complaint.passenger_display_name("HRECHKOVSKYI/IVAN MR") == "Ivan Hrechkovskyi"
    assert complaint.passenger_display_name("DOE/JANE") == "Jane Doe"


def test_cancelled_letter_has_amount_articles_and_pnr(fake_llm):
    fake_llm(echo_polish)
    r = complaint.write_complaint(req())
    assert r.compensation_eur == 250 and "EUR 250" in r.body and "Article 7(1)(a)" in r.body
    assert "ZX9Q7K" in r.subject and "ZX9Q7K" in r.body and "John Doe" in r.body
    assert "Article 5(3)" in r.body and "Article 8" in r.body and "{{" not in r.body + r.subject
    assert r.claim_url.startswith("https://wizzair.com") and r.to_email is None


def test_personal_data_never_sent_to_llm(fake_llm):
    seen = fake_llm(echo_polish)
    complaint.write_complaint(req(details="Waited 5 hours"))
    prompt = seen[0]
    assert "ZX9Q7K" not in prompt and "John" not in prompt and "DOE" not in prompt
    assert "{{PNR}}" in prompt and "{{PASSENGER_NAME}}" in prompt and "{{AMOUNT}}" in prompt
    assert "EUR 250" not in prompt  # the amount is filled in only after the LLM


def test_llm_changing_numbers_falls_back_to_template(fake_llm):
    fake_llm(lambda p: json.dumps({"subject": "Claim {{PNR}}", "body": "Pay me {{AMOUNT}} {{PASSENGER_NAME}} 9999",
                                   "explanation": "x"}))
    r = complaint.write_complaint(req(details="My words"))
    assert "Article 7(1)(a)" in r.body and "9999" not in r.body and "My words" in r.body


def test_llm_dropping_placeholder_falls_back(fake_llm):
    fake_llm(lambda p: echo_polish(p).replace("{{PNR}}", "your booking"))
    assert "ZX9Q7K" in complaint.write_complaint(req()).body


def test_llm_outage_uses_template(fake_llm):
    fake_llm(llm.LLMUnavailable("429"))
    r = complaint.write_complaint(req(details="Cancelled at the gate"))
    assert "EUR 250" in r.body and "Cancelled at the gate" in r.body and "[PASSENGER DESCRIPTION]" not in r.body


def test_long_haul_band_c():
    r = complaint.write_complaint(req(to="DXB"), use_llm=False)
    assert r.compensation_eur == 600 and "Article 7(1)(c)" in r.body


def test_short_delay_claims_expenses_only():
    r = complaint.write_complaint(req(status="delayed", delay=90), use_llm=False)
    assert r.compensation_eur is None and "Compensation of" not in r.body and "Article 9" in r.body
    assert "Sturgeon" in r.body


def test_endpoint(fake_llm):
    fake_llm(echo_polish)
    body = req().model_dump(by_alias=True)
    r = TestClient(app).post("/api/complaint", json=body)
    assert r.status_code == 200
    assert {"subject", "body", "to_email", "claim_url", "explanation", "compensation_eur"} <= set(r.json())

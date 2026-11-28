"""Complaint letter to the airline (EU261).

- The letter is built from a template by code: flight, route, dates, legal basis and the
  compensation amount come from rights.assess() — never from the LLM.
- The LLM only polishes the wording and weaves in the passenger's own description.
  It sees placeholders ({{PASSENGER_NAME}}, {{PNR}}, {{AMOUNT}}) instead of personal data,
  so booking details never leave the server, and it cannot change the amount.
- If the polished text drops a placeholder or changes a number, the template is used.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import re

from app.ai import cache, llm, rights
from app.models.schemas import ComplaintRequest, ComplaintResponse

log = logging.getLogger(__name__)

YOUR_EUROPE_COMPLAIN = "https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm"

# Official claim channels (checked 2026-11-28). Airlines take EU261 claims via web forms;
# none of these publishes an e-mail address for claims, so to_email stays None.
AIRLINES: dict[str, tuple[str, str]] = {
    "W6": ("Wizz Air", "https://wizzair.com/en-gb/help-centre/my-wizz-account/claims-and-compensation"),
    "W4": ("Wizz Air", "https://wizzair.com/en-gb/help-centre/my-wizz-account/claims-and-compensation"),
    "FR": ("Ryanair", "https://help.ryanair.com/hc/en-ie/sections/12488602662545-EU-261-Passenger-Rights"),
    "RK": ("Ryanair", "https://help.ryanair.com/hc/en-ie/sections/12488602662545-EU-261-Passenger-Rights"),
    "LO": ("LOT Polish Airlines", "https://www.lot.com/us/en/passenger-complaint-after"),
    "LH": ("Lufthansa", "https://www.lufthansa.com/de/en/support/fast-compensation"),
    "U2": ("easyJet", "https://www.easyjet.com/en/claim/EU261"),
    "EC": ("easyJet", "https://www.easyjet.com/en/claim/EU261"),
    "OS": ("Austrian Airlines", "https://www.austrian.com/at/en/footer-pages/help-and-contact/"
                                "application-for-compensation-in-the-event-of-flight-irregularities"),
}

PLACEHOLDERS = ("{{PASSENGER_NAME}}", "{{PNR}}", "{{AMOUNT}}")


# ---------------------------------------------------------------- helpers

def passenger_display_name(raw: str) -> str:
    """'HRECHKOVSKYI/IVAN MR' (BCBP) -> 'Ivan Hrechkovskyi'."""
    if "/" not in raw:
        return raw.strip().title()
    last, first = raw.split("/", 1)
    first = re.sub(r"\s+(MR|MRS|MS|MISS|MSTR|DR)$", "", first.strip(), flags=re.I)
    return f"{first.title()} {last.strip().title()}".strip()


def _date(iso: str | None) -> str:
    try:
        return dt.date.fromisoformat((iso or "")[:10]).strftime("%-d %B %Y")
    except ValueError:
        return iso or "[date]"


def _airport(iata: str | None) -> str:
    a = rights._airports().get((iata or "").upper())
    return f"{a[3]} ({iata.upper()})" if a else (iata or "[airport]")


# ---------------------------------------------------------------- template (code decides content)

def build_draft(req: ComplaintRequest) -> tuple[str, str, int | None, str]:
    """-> (subject, body, compensation_eur, explanation_en); personal data as placeholders."""
    t = req.ticket.model_dump(by_alias=True)
    f = req.flight.model_dump()
    code, date = f["flight_iata"], _date(t.get("date") or f.get("scheduled_dep"))
    airline_name, claim_url = AIRLINES.get(t.get("airline_iata", "").upper(), (None, None))

    r = rights.assess({**f, "from": t.get("from"), "to": t.get("to")},
                      airline_iata=t.get("airline_iata"))
    amount = r.compensation_eur
    distance = f.get("distance_km") or rights.great_circle_km(t.get("from"), t.get("to"))
    status, delay = f.get("status"), int(f.get("delay_min") or 0)

    if status == "cancelled":
        happened = f"Flight {code} scheduled for {date} was cancelled."
        legal = ("Under Articles 5(1) and 7 of Regulation (EC) No 261/2004, passengers whose flight is cancelled "
                 "are entitled to compensation unless they were informed at least two weeks before departure, "
                 "and to care under Article 9 and a refund or re-routing under Article 8.")
    elif status == "delayed":
        happened = f"Flight {code} scheduled for {date} was delayed by approximately {delay} minutes."
        legal = ("Under Articles 6 and 9 of Regulation (EC) No 261/2004 passengers are entitled to care during long "
                 "delays and, as confirmed by the Court of Justice of the European Union (Sturgeon, joined cases "
                 "C-402/07 and C-432/07), to compensation under Article 7 when they reach their final destination "
                 "three hours or more late.")
    else:
        happened = f"Flight {code} scheduled for {date} was disrupted."
        legal = "I refer to my rights under Regulation (EC) No 261/2004."

    requests = []
    if amount:
        intra = (rights.airport_country(t.get("from")) in rights.EU261_AREA
                 and rights.airport_country(t.get("to")) in rights.EU261_AREA)
        band = ("(a)" if distance and distance <= 1500 else
                "(b)" if distance and (intra or distance <= 3500) else "(c)")
        requests.append(f"Compensation of {{{{AMOUNT}}}} under Article 7(1){band} of the Regulation "
                        f"(flight distance approximately {distance:,.0f} km)." if distance else
                        "Compensation of {{AMOUNT}} under Article 7(1) of the Regulation.")
    requests.append("Reimbursement of the reasonable expenses I incurred for meals, accommodation and transport "
                    "that were not provided by the airline (Article 9); receipts are attached.")
    if status == "cancelled":
        requests.append("If not already provided, a full refund of the ticket within seven days or re-routing, "
                        "as I choose (Article 8).")

    numbered = "\n".join(f"{i}. {x}" for i, x in enumerate(requests, 1))
    to = f"{airline_name} Customer Relations" if airline_name else "Customer Relations"
    subject = (f"EU261 claim – flight {code} on {date} ({t.get('from')}–{t.get('to')}), booking {{{{PNR}}}}")
    body = f"""Dear {to},

I am writing about flight {code} from {_airport(t.get('from'))} to {_airport(t.get('to'))} on {date}, booking reference {{{{PNR}}}}.

{happened}
[PASSENGER DESCRIPTION]

{legal}

I therefore request:
{numbered}

The airline is released from paying compensation only if it can prove that the disruption was caused by extraordinary circumstances which could not have been avoided even if all reasonable measures had been taken (Article 5(3)). If you rely on such circumstances, please state them specifically.

Please reply within 14 days and transfer the amount to the bank account below.

Yours faithfully,
{{{{PASSENGER_NAME}}}}
[Your e-mail / phone]
[IBAN / bank account]"""

    where = f"the airline's official claim form ({claim_url})" if claim_url else "the airline's customer relations"
    explanation = (f"Your letter is ready. Send it through {where}, attach your boarding pass and receipts for meals, "
                   "hotel or transport, and fill in your contact and bank details. If the airline rejects the claim or "
                   "does not reply within about 6–8 weeks, you can complain to the national enforcement body in the "
                   f"country where the incident happened (see Your Europe: {YOUR_EUROPE_COMPLAIN}).")
    return subject, body, amount, explanation


# ---------------------------------------------------------------- LLM polishing (wording only)

POLISH_PROMPT = """You polish a complaint letter from an air passenger to an airline under EU Regulation 261/2004.

Rules:
- Write the letter (subject and body) in the language with code "{letter_lang}". Formal, firm, polite, concise.
- Replace the line [PASSENGER DESCRIPTION] with 1-3 sentences based on the passenger's own words below,
  translated into the letter language. If there are no words, remove that line.
- Keep EXACTLY, unchanged: every placeholder {{{{PASSENGER_NAME}}}}, {{{{PNR}}}}, {{{{AMOUNT}}}}; all bracketed fields
  like [IBAN / bank account]; flight numbers, dates, distances, article and case numbers.
- Do not add new demands, amounts, facts or legal claims. Do not invent what happened.
- "explanation": translate the given explanation into the language with code "{lang}" (keep the URLs).

Passenger's own words (may be empty): {details}

Return ONLY JSON: {{"subject": "...", "body": "...", "explanation": "..."}}

Draft subject: {subject}

Draft body:
{body}

Explanation (English): {explanation}"""


def _numbers(s: str) -> list[str]:
    return sorted(re.findall(r"\d+", s))


def _valid(draft_subject: str, draft_body: str, out: dict) -> bool:
    if not all(isinstance(out.get(k), str) and out[k].strip() for k in ("subject", "body", "explanation")):
        return False
    text = out["subject"] + "\n" + out["body"]
    if any(p in (draft_subject + draft_body) and p not in text for p in PLACEHOLDERS):
        return False
    # every number in the draft (flight, date, distance, articles, 14 days) must survive
    have = set(re.findall(r"\d+", text))
    return all(n in have for n in set(re.findall(r"\d+", draft_subject + draft_body)))


def polish(subject: str, body: str, explanation: str, *, details: str | None, lang: str,
           letter_lang: str) -> tuple[str, str, str]:
    prompt = POLISH_PROMPT.format(letter_lang=letter_lang, lang=lang, details=(details or "").strip()[:1000],
                                  subject=subject, body=body, explanation=explanation)
    key = cache.make_key("complaint", prompt)  # prompt has placeholders only -> no personal data cached
    if (hit := cache.get(key)) is not None:
        return tuple(hit)
    try:
        out = json.loads(llm.generate(prompt, json_mode=True, max_tokens=3000))
        if _valid(subject, body, out):
            result = (out["subject"].strip(), out["body"].strip(), out["explanation"].strip())
            cache.put(key, list(result), label="complaint letter (placeholders)")
            return result
        log.warning("polished complaint failed validation; using template")
    except Exception as e:  # noqa: BLE001 — any LLM problem -> deterministic template
        log.warning("complaint polishing failed: %s", e)
    plain = body.replace("[PASSENGER DESCRIPTION]\n", (details.strip() + "\n") if details else "")
    return subject, plain, explanation


def _fill(text: str, req: ComplaintRequest, amount: int | None) -> str:
    return (text.replace("{{PASSENGER_NAME}}", passenger_display_name(req.ticket.passenger_name))
                .replace("{{PNR}}", req.ticket.pnr)
                .replace("{{AMOUNT}}", f"EUR {amount}" if amount else "[amount]"))


def write_complaint(req: ComplaintRequest, *, use_llm: bool = True) -> ComplaintResponse:
    subject, body, amount, explanation = build_draft(req)
    if use_llm:
        subject, body, explanation = polish(subject, body, explanation, details=req.details,
                                            lang=req.lang, letter_lang=req.letter_lang)
    else:
        body = body.replace("[PASSENGER DESCRIPTION]\n", (req.details.strip() + "\n") if req.details else "")
    _, claim_url = AIRLINES.get(req.ticket.airline_iata.upper(), (None, None))
    return ComplaintResponse(subject=_fill(subject, req, amount), body=_fill(body, req, amount),
                             to_email=None, claim_url=claim_url, explanation=explanation,
                             compensation_eur=amount)

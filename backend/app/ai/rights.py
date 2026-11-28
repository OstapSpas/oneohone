"""EU261 passenger rights — computed deterministically in code, NOT by the LLM.

Inputs: flight status (Backend / mock) + route (from/to airports) -> amounts, care,
conditions, each with the regulation article it comes from. The LLM is used only
to translate the finished text (`localize`), never to decide numbers.

Wording is deliberately "you may be entitled to": we don't know the cause of the
disruption (extraordinary circumstances) or when the passenger was informed.
"""
from __future__ import annotations

import json
import logging
import math
import re
from functools import lru_cache
from pathlib import Path

from app.ai import backend_bridge as back
from app.models.schemas import RightsResponse, Source

log = logging.getLogger(__name__)

EU261_URL = "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32004R0261"
EU1107_URL = "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32006R1107"
YOUR_EUROPE_URL = "https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm"

EU27 = {"AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV",
        "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"}
EU261_AREA = EU27 | {"IS", "NO", "CH"}  # the Regulation also applies to Iceland, Norway, Switzerland

# operating carrier -> country (only matters for flights INTO the EU from outside)
AIRLINE_COUNTRY = {"W6": "HU", "W4": "MT", "FR": "IE", "RK": "AT", "LO": "PL", "LH": "DE", "OS": "AT",
                   "KL": "NL", "AF": "FR", "SN": "BE", "AZ": "IT", "IB": "ES", "VY": "ES", "TP": "PT",
                   "SK": "SE", "AY": "FI", "EW": "DE", "EC": "AT", "U2": "GB", "BA": "GB", "TK": "TR",
                   "EK": "AE", "QR": "QA", "LY": "IL", "LX": "CH"}

SRC = {
    "art5": ("EU Regulation 261/2004, Article 5 – Cancellation", EU261_URL),
    "art6": ("EU Regulation 261/2004, Article 6 – Delay", EU261_URL),
    "art7": ("EU Regulation 261/2004, Article 7 – Right to compensation", EU261_URL),
    "art8": ("EU Regulation 261/2004, Article 8 – Right to reimbursement or re-routing", EU261_URL),
    "art9": ("EU Regulation 261/2004, Article 9 – Right to care", EU261_URL),
    "art11": ("EU Regulation 261/2004, Article 11 – Persons with reduced mobility", EU261_URL),
    "prm7": ("EU Regulation 1107/2006, Article 7 – Right to assistance at airports", EU1107_URL),
    "ye_delay": ("Your Europe – Air passenger rights: compensation for delay at arrival", YOUR_EUROPE_URL),
}


class FlightNotFound(LookupError):
    pass


# ---------------------------------------------------------------- geography

@lru_cache(maxsize=1)
def _airports() -> dict[str, list]:
    path = Path(__file__).parent / "data" / "airports.json"
    return json.loads(path.read_text(encoding="utf-8"))["airports"]


def airport_country(iata: str | None) -> str | None:
    a = _airports().get((iata or "").upper())
    return a[2] if a else None


def great_circle_km(from_iata: str | None, to_iata: str | None) -> float | None:
    """EU261 Art. 7(4): distances are measured by the great circle route method."""
    a, b = _airports().get((from_iata or "").upper()), _airports().get((to_iata or "").upper())
    if not a or not b:
        return None
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return round(2 * 6371.0 * math.asin(math.sqrt(h)), 1)


# ---------------------------------------------------------------- rules (pure functions)

def compensation_eur(distance_km: float, intra_eu: bool) -> int:
    """Art. 7(1): €250 up to 1500 km; €400 intra-EU over 1500 km or 1500-3500 km; €600 otherwise."""
    if distance_km <= 1500:
        return 250
    if intra_eu or distance_km <= 3500:
        return 400
    return 600


def rerouting_hours(distance_km: float, intra_eu: bool) -> int:
    """Art. 7(2): compensation may be halved if re-routing arrives within 2 / 3 / 4 hours."""
    return 2 if distance_km <= 1500 else 3 if (intra_eu or distance_km <= 3500) else 4


def care_threshold_hours(distance_km: float, intra_eu: bool) -> int:
    """Art. 6(1): care is due from a departure delay of 2 / 3 / 4 hours (same distance bands)."""
    return rerouting_hours(distance_km, intra_eu)


def delay_compensation_eur(distance_km: float, intra_eu: bool, arrival_delay_min: int) -> int | None:
    """Arrival delay of 3h+ gives the Art. 7 amount (CJEU case law, as explained by Your Europe);
    for long non-EU flights (>3500 km) a 3-4h delay gives 50% (€300)."""
    if arrival_delay_min < 180:
        return None
    full = compensation_eur(distance_km, intra_eu)
    if full == 600 and arrival_delay_min < 240:
        return 300
    return full


def in_scope(from_iata: str | None, to_iata: str | None, airline_iata: str | None) -> bool | None:
    """Art. 3(1): departing from an EU airport (any airline), or arriving in the EU on an EU airline."""
    dep, arr = airport_country(from_iata), airport_country(to_iata)
    if dep in EU261_AREA:
        return True
    if arr in EU261_AREA:
        carrier = AIRLINE_COUNTRY.get((airline_iata or "").upper())
        return None if carrier is None else carrier in EU261_AREA
    return False if dep and arr else None


# ---------------------------------------------------------------- assessment

def _fmt_h(h: int) -> str:
    return f"{h} hour{'s' if h != 1 else ''}"


def assess(flight: dict, *, from_iata: str | None = None, to_iata: str | None = None,
           airline_iata: str | None = None, notice_days: int | None = None, prm: bool = False) -> RightsResponse:
    code = flight.get("flight_iata", "your flight")
    status = flight.get("status")
    delay = int(flight.get("delay_min") or 0)
    from_iata = from_iata or flight.get("from")
    to_iata = to_iata or flight.get("to")
    airline_iata = airline_iata or flight.get("airline_iata") or (code[:2] if len(code) > 2 else None)

    distance = flight.get("distance_km") or great_circle_km(from_iata, to_iata)
    to_country = airport_country(to_iata)
    intra_eu = bool(airport_country(from_iata) in EU261_AREA and to_country in EU261_AREA)

    used: list[str] = []
    care: list[str] = []
    conditions: list[str] = []

    def cite(*keys: str) -> None:
        used.extend(k for k in keys if k not in used)

    scope = in_scope(from_iata, to_iata, airline_iata)
    if scope is False:
        return RightsResponse(
            summary=f"EU Regulation 261/2004 does not seem to apply to {code}: it covers flights departing "
                    "from the EU, or arriving in the EU on an EU airline.",
            compensation_eur=None, care=[], conditions=["Check the passenger-rights rules of the departure country."],
            sources=[Source(title="EU Regulation 261/2004, Article 3 – Scope", url=EU261_URL)])
    if scope is None:
        conditions.append("EU261 applies to flights departing from the EU, or arriving in the EU on an EU airline "
                          "(Art. 3).")

    dist_txt = f"about {distance:,.0f} km" if distance else "unknown distance"
    amount: int | None = None

    if status == "cancelled":
        cite("art5", "art7", "art8", "art9")
        if distance:
            amount = compensation_eur(distance, intra_eu)
            half = rerouting_hours(distance, intra_eu)
            conditions.append(f"Compensation of €{amount} applies to this distance ({dist_txt}) under Art. 7(1).")
            conditions.append(f"The airline may halve it (to €{amount // 2}) if it offers re-routing that arrives "
                              f"no more than {_fmt_h(half)} after your original arrival time (Art. 7(2)).")
        else:
            conditions.append("Compensation depends on distance: €250 (up to 1,500 km), €400 (1,500–3,500 km or "
                              "within the EU), €600 (longer flights) (Art. 7(1)).")
        if notice_days is not None and notice_days >= 14:
            amount = None
            conditions.append("No compensation: you were informed at least 14 days before departure (Art. 5(1)(c)).")
        else:
            conditions.append("Compensation is due only if you were told about the cancellation less than 14 days "
                              "before departure; with 7–14 days' or under 7 days' notice it can be excluded if you "
                              "were offered a close alternative flight (Art. 5(1)(c)).")
        conditions.append("No compensation if the airline proves extraordinary circumstances, e.g. bad weather or "
                          "an air traffic control strike (Art. 5(3)). Your right to care stays in any case.")
        care += [
            "Choose between a full refund within 7 days, re-routing at the earliest opportunity, or re-routing "
            "later at your convenience (Art. 8(1)).",
            "Free meals and refreshments in reasonable relation to the waiting time (Art. 9(1)(a)).",
            "Two free phone calls or e-mails (Art. 9(2)).",
            "If the new flight is the next day or later: free hotel and transport between the airport and the hotel "
            "(Art. 5(1)(b), Art. 9(1)(b)-(c)).",
        ]
        summary = (f"Your flight {code} is cancelled. You may be entitled to "
                   + (f"€{amount} compensation ({dist_txt}, EU261 Art. 7)" if amount else "compensation under EU261")
                   + ", unless the cancellation was caused by extraordinary circumstances. The airline must offer "
                     "you a refund or re-routing and free meals and refreshments while you wait.")

    elif status == "delayed" and delay > 0:
        cite("art6", "art9")
        threshold = care_threshold_hours(distance, intra_eu) if distance else 2
        if delay >= threshold * 60:
            care += ["Free meals and refreshments in reasonable relation to the waiting time (Art. 6(1)(i), 9(1)(a)).",
                     "Two free phone calls or e-mails (Art. 9(2)).",
                     "If the new departure is the next day: free hotel and transport to it (Art. 6(1)(ii), 9(1)(b)-(c))."]
        else:
            conditions.append(f"Free meals and refreshments are due once the delay reaches {_fmt_h(threshold)} for "
                              f"this distance (Art. 6(1)); now: {delay} min.")
        if delay >= 300:
            cite("art8")
            care.append("Delay of 5 hours or more: you may cancel the trip and get a full refund within 7 days "
                        "(Art. 6(1)(iii), 8(1)(a)).")
        if distance:
            amount = delay_compensation_eur(distance, intra_eu, delay)
            cite("art7", "ye_delay")
            if amount:
                conditions.append(f"Compensation of €{amount} for arriving 3 hours or more late ({dist_txt}). It is "
                                  "based on the delay at your final destination; we estimate it from the departure "
                                  "delay.")
            else:
                conditions.append(f"If you reach your final destination 3 hours or more late, you may be entitled to "
                                  f"€{delay_compensation_eur(distance, intra_eu, 240)} compensation ({dist_txt}).")
        conditions.append("No compensation if the airline proves extraordinary circumstances (e.g. weather, air "
                          "traffic control strike); care must still be provided.")
        summary = (f"Your flight {code} is delayed by about {delay} minutes. "
                   + (f"You may be entitled to €{amount} compensation if you arrive 3+ hours late. " if amount else "")
                   + ("You are entitled to free meals and refreshments now." if care else
                      f"Free meals and refreshments start at a {_fmt_h(threshold)} delay."))

    else:
        cite("art7")
        summary = (f"No disruption reported for {code} — no EU261 claims at the moment. If it is cancelled or "
                   "arrives 3+ hours late, you may be entitled to "
                   + (f"€{compensation_eur(distance, intra_eu)} compensation." if distance else "compensation."))

    if prm:
        cite("prm7", "art11")
        care.append("Free assistance at the airport for persons with reduced mobility — use a PRM call point or ask "
                    "staff (EU 1107/2006 Art. 7); you get priority for care (EU261 Art. 9(3), Art. 11).")

    return RightsResponse(summary=summary, compensation_eur=amount, care=care, conditions=conditions,
                          sources=[Source(title=SRC[k][0], url=SRC[k][1]) for k in used])


def get_rights(flight_iata: str, *, ticket: dict | None = None, flight: dict | None = None,
               notice_days: int | None = None, prm: bool = False, lang: str = "en") -> RightsResponse:
    t = ticket or {}
    f = back.get_flight(flight_iata, ticket={"flight_iata": flight_iata, **t} if t else None) or flight
    if not f:
        raise FlightNotFound(flight_iata)
    resp = assess(f, from_iata=t.get("from"), to_iata=t.get("to"), airline_iata=t.get("airline_iata"),
                  notice_days=notice_days, prm=prm)
    return localize(resp, lang)


# ---------------------------------------------------------------- translation (LLM, text only)

_NUM = re.compile(r"\d+")


def _translate(payload: str, lang: str) -> str:
    from app.ai import cache, llm
    key = cache.make_key("rights_tr", [payload, lang])
    if (hit := cache.get(key)) is not None:
        return hit
    prompt = (f"Translate the string values of this JSON into the language with code '{lang}'. Keep the JSON "
              "structure and keys. Keep every number, €, article references (Art. 7(1)) and flight numbers exactly. "
              "Keep the cautious wording ('may be entitled'). Return only JSON.\n\n" + payload)
    out = llm.generate(prompt, json_mode=True)
    cache.put(key, out, label=f"rights translation ({lang})")
    return out


def localize(resp: RightsResponse, lang: str) -> RightsResponse:
    """Translate summary/care/conditions; on any problem (or changed numbers) keep English."""
    if not lang or lang.lower().startswith("en"):
        return resp
    original = {"summary": resp.summary, "care": resp.care, "conditions": resp.conditions}
    payload = json.dumps(original, ensure_ascii=False)
    try:
        out = json.loads(_translate(payload, lang.lower()))
        if (sorted(_NUM.findall(json.dumps(out, ensure_ascii=False))) != sorted(_NUM.findall(payload))
                or len(out.get("care", [])) != len(resp.care) or len(out.get("conditions", [])) != len(resp.conditions)):
            raise ValueError("translation changed numbers or items")
        return resp.model_copy(update={"summary": out["summary"], "care": out["care"], "conditions": out["conditions"]})
    except Exception as e:  # noqa: BLE001
        log.warning("rights translation to %s failed, keeping English: %s", lang, e)
        return resp

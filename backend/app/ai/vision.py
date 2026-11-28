""""Where am I?" — read the text on a sign photo, match it to known sign nodes.

1. Vision model (glm-5.3-flash) reads every text on the photo -> {"texts": [...]}
2. Deterministic matching against signs.json:
   - a single gate code ("A12", "Gate B4")              -> gate node, high
   - landmark / lounge / venue name (fuzzy, rapidfuzz)  -> node (+ place_id), high/medium
   - direction sign naming both piers ("A1-A19", "B1-B19") -> skycourt, medium
     (the piers split right after SkyCourt security)
   - nothing / ambiguous (e.g. "WHSmith" exists 5x)      -> node_id None, low
   read_text is always returned, so the app can show what was read.

signs.json is PROVISIONAL (OSM gates + bud.hu venues): swap in Front 2's list
({node_id, expected_texts}) when the map graph exists; see scripts/build_signs.py.
"""
from __future__ import annotations

import json
import logging
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from rapidfuzz import fuzz

import hashlib

from app.ai import cache, llm
from app.models.schemas import LocateResponse

log = logging.getLogger(__name__)

SIGNS_FILE = Path(__file__).parent / "signs.json"
HIGH, MEDIUM = 92, 82          # fuzzy score thresholds
MIN_LEN = 4                    # ignore very short texts for fuzzy matching

READ_PROMPT = """This photo was taken by a passenger inside or at Budapest Airport (BUD).
Read ALL text you can see on signs, direction boards, gate screens, shopfronts and building lettering.
Return ONLY JSON: {"texts": ["...", "..."]} with one item per separate line or sign.
Copy text exactly as written (keep Hungarian words, gate codes like "A12", ranges like "A1-A19").
Do not guess text you cannot read. If there is no readable text, return {"texts": []}."""

_DASH = re.compile(r"\s*[‐‑‒–—―-]\s*")
_RANGE = re.compile(r"\b([AB])\s?(\d{1,2})\s*-\s*([AB])?\s?(\d{1,2})\b")
_GATE = re.compile(r"\b([AB])\s?(\d{1,2})\b")


@dataclass(frozen=True)
class Sign:
    node_id: str
    kind: str
    name: str
    texts: tuple[str, ...]        # normalized expected texts
    place_id: str | None = None


def normalize(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.replace("’", "'").replace("&", " and ")
    s = _DASH.sub("-", s)
    s = re.sub(r"[^\w\s'@.-]", " ", s)
    return re.sub(r"\s+", " ", s).strip().upper()


@lru_cache(maxsize=1)
def load_signs() -> list[Sign]:
    raw = json.loads(SIGNS_FILE.read_text(encoding="utf-8"))
    return [Sign(s["node_id"], s["kind"], s["name"], tuple(normalize(t) for t in s["expected_texts"]),
                 s.get("place_id")) for s in raw]


def _gates() -> dict[str, Sign]:
    return {s.node_id.removeprefix("gate_"): s for s in load_signs() if s.kind == "gate"}


# ---------------------------------------------------------------- reading

def read_texts(image: bytes, mime: str = "image/jpeg") -> list[str]:
    raw = llm.generate_vision(READ_PROMPT, image, mime=mime, json_mode=True)
    try:
        data = json.loads(re.search(r"\{.*\}", raw, re.S).group(0))
        texts = data.get("texts", [])
    except (AttributeError, json.JSONDecodeError):
        log.warning("vision returned non-JSON: %r", raw[:200])
        return [raw.strip()] if raw.strip() else []
    return [str(t).strip() for t in texts if str(t).strip()]


# ---------------------------------------------------------------- matching

@dataclass
class Match:
    sign: Sign | None
    confidence: str
    reason: str


def _digit_tokens_ok(expected: str, read: str) -> bool:
    """'TERMINAL 2A' must not match 'TERMINAL 2B': tokens with digits must appear exactly."""
    need = {t for t in expected.split() if any(c.isdigit() for c in t)}
    return need <= set(read.split())


def _fuzzy(read_texts_norm: list[str], kinds: set[str]) -> list[tuple[float, int, Sign]]:
    """-> [(score, matched_len, sign)], best first; longer (more specific) names win ties."""
    best: dict[str, tuple[float, int, Sign]] = {}
    for sign in load_signs():
        if sign.kind not in kinds:
            continue
        for exp in sign.texts:
            if len(exp) < MIN_LEN:
                continue
            for read in read_texts_norm:
                if len(read) < MIN_LEN or not _digit_tokens_ok(exp, read):
                    continue
                # whole-string similarity, or the expected name contained in a longer line
                score = max(fuzz.ratio(exp, read),
                            fuzz.partial_ratio(exp, read) if len(exp) >= 6 and len(read) >= len(exp) else 0)
                if (score, len(exp)) > best.get(sign.node_id, (0, 0, None))[:2]:
                    best[sign.node_id] = (score, len(exp), sign)
    return sorted(best.values(), key=lambda x: (-x[0], -x[1]))


def _best_named(norm: list[str], kinds: set[str]) -> Match | None:
    fuzzy = _fuzzy(norm, kinds)
    if not fuzzy or fuzzy[0][0] < MEDIUM:
        return None
    top_score, _, top = fuzzy[0]
    # same brand in several places ("WHSmith" x5) -> can't tell where you are
    same_name = [s for sc, _, s in fuzzy if sc >= top_score - 1 and s.name != top.name and set(s.texts) & set(top.texts)]
    if same_name:
        log.info("ambiguous name %s (%d locations)", top.name, len(same_name) + 1)
        return None
    return Match(top, "high" if top_score >= HIGH else "medium", f"name '{top.name}' ({top_score:.0f})")


def _neighbours(found: list[Sign], span: int = 3) -> bool:
    codes = [s.node_id.removeprefix("gate_") for s in found]
    nums = [int(c[1:]) for c in codes]
    return len({c[0] for c in codes}) == 1 and max(nums) - min(nums) <= span


def match(texts: list[str]) -> Match:
    norm = [normalize(t) for t in texts]
    joined = " | ".join(norm)

    # 1. gate codes (ranges removed first: "A1-A19" is a direction, not a location)
    ranges = _RANGE.findall(joined)
    codes = list(dict.fromkeys(f"{l}{int(n)}" for l, n in _GATE.findall(_RANGE.sub(" ", joined))))
    gates = _gates()
    found = [gates[g] for g in codes if g in gates]          # in reading order
    if len(found) == 1:
        return Match(found[0], "high", f"gate code {found[0].name}")
    if len(found) > 1 and _neighbours(found):
        # e.g. screens of A3 and A4 side by side: you're there; the first-read one is the most prominent
        return Match(found[0], "medium", f"neighbouring gates {[s.name for s in found]}, took the first")

    # 2. shopfronts / lounge entrances: you are standing at that place
    if m := _best_named(norm, {"shop", "restaurant", "lounge"}):
        return m

    # 3. direction sign towards both piers -> SkyCourt (beats "Passport control" on the same
    #    sign: landmark names on direction boards say where to go, not where you are)
    piers = {r[0] for r in ranges} | {r[2] for r in ranges if r[2]}
    if piers >= {"A", "B"}:
        sky = next((s for s in load_signs() if s.node_id == "skycourt"), None)
        if sky:
            return Match(sky, "medium", "direction sign to both piers A and B")

    # 4. landmark lettering ("Budapest Ferihegy 2A", "SkyCourt")
    if m := _best_named(norm, {"landmark"}):
        return m

    if len(found) > 1:
        return Match(None, "low", f"several gate codes: {[s.name for s in found]}")
    return Match(None, "low", "no known sign text")


def locate(image: bytes, mime: str = "image/jpeg") -> LocateResponse:
    key = cache.make_key("locate", hashlib.sha256(image).hexdigest())
    texts = cache.get(key)          # cache what was READ; matching always reruns on the current signs.json
    if texts is None:
        try:
            texts = read_texts(image, mime)
        except llm.LLMUnavailable as e:
            log.warning("vision unavailable: %s", e)
            return LocateResponse(node_id=None, read_text="", confidence="low")
        cache.put(key, texts, label=f"locate: {' | '.join(texts)[:80]}")
    m = match(texts)
    log.info("locate: %s -> %s (%s)", texts, m.sign.node_id if m.sign else None, m.reason)
    return LocateResponse(
        node_id=m.sign.node_id if m.sign else None,
        place_id=m.sign.place_id if m.sign else None,
        read_text=" | ".join(texts),
        confidence=m.confidence,
    )

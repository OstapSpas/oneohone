"""Photo -> position on an airport's OSM map (start of navigation and "I'm lost").

GPS is not precise indoors, so the passenger photographs the nearest sign:
1. the vision model reads every text on the photo (vision.read_texts, airport-agnostic prompt);
2. the texts are matched against signs built from THIS airport's map package
   (data/airports/{IATA}): gate names, venue names, plus the optional hand-made signs.json;
3. one match -> position; the same name in several places (a chain shop) -> the one closest to
   the passenger's last known position (`near`), or, without it, the candidates themselves so
   the app can show them on the map. Nothing is guessed.

Works for any airport with a map package; BUD's old 35-node graph stays with /api/locate.
"""
from __future__ import annotations

import hashlib
import logging
import re
from dataclasses import dataclass
from functools import lru_cache

from app.ai import cache, vision
from app.ai.vision import HIGH, MEDIUM, MIN_LEN, normalize
from app.services import airport_graph as ag
from app.services import data

log = logging.getLogger(__name__)

MAX_CANDIDATES = 5
# venue categories whose shopfront tells where you stand
PLACE_CATEGORIES = {"shop", "food", "cafe", "lounge", "info", "atm", "pharmacy", "hotel"}
# names that exist everywhere in a terminal: reading them says nothing about the position
GENERIC_NAMES = {"INFORMATION", "INFO", "TOILET", "TOILETS", "WC", "EXIT", "ENTRANCE", "ATM", "SHOP", "CAFE",
                 "RESTAURANT", "DUTY FREE", "LOUNGE", "GATE", "GATES", "SEATING"}

_CODE = re.compile(r"\b([A-Z]{1,2})\s?(\d{1,3})\b")
_RANGE = re.compile(r"\b([A-Z]{1,2})\s?(\d{1,3})\s*-\s*([A-Z]{1,2})?\s?(\d{1,3})\b")


@dataclass(frozen=True)
class MapSign:
    node_id: str
    place_id: str | None
    name: str
    kind: str                    # gate | place | landmark
    texts: tuple[str, ...]       # normalized expected texts
    lat: float
    lon: float
    floor: int
    direction_to: tuple[str, ...] = ()   # landmark: a direction sign naming all these piers puts you here


def _own_names(iata: str) -> set[str]:
    """The airport's own name and city: printed everywhere, so they never locate anyone."""
    a = data.airport(iata) or {}
    names = {a.get("name"), a.get("city"), ag.config(iata).get("name")}
    out = {normalize(n) for n in names if n}
    out |= {f"{normalize(a['city'])} AIRPORT" for _ in [0] if a.get("city")}
    return out


@lru_cache(maxsize=8)
def map_signs(iata: str) -> tuple[MapSign, ...]:
    signs: list[MapSign] = []
    generic = GENERIC_NAMES | _own_names(iata)
    for p in ag.places(iata):
        name = (p.get("name") or "").strip()
        if not name or not p.get("node_id") or p.get("lat") is None:
            continue
        common = dict(node_id=p["node_id"], place_id=p["id"], name=name,
                      lat=p["lat"], lon=p["lon"], floor=p.get("floor", 1))
        if p.get("category") == "gate":
            # paired gates ("H1/H3", Madrid T4): either number on a screen means this spot
            for code in sorted(ag.gate_codes(name)):
                if _CODE.fullmatch(code):
                    signs.append(MapSign(kind="gate", texts=(code, f"GATE {code}"), **common))
        elif p.get("category") in PLACE_CATEGORIES:
            text = normalize(name)
            if len(text) >= MIN_LEN and text not in generic:
                signs.append(MapSign(kind="place", texts=(text,), **common))
    idx = ag.node_index(iata)
    for s in ag.signs(iata):
        n = idx.get(s.get("node_id"))
        if n:
            signs.append(MapSign(node_id=n["id"], place_id=None, name=s.get("name") or n["id"], kind="landmark",
                                 texts=tuple(normalize(t) for t in s.get("expected_texts", [])),
                                 lat=n["lat"], lon=n["lon"], floor=n.get("floor", 1),
                                 direction_to=tuple(s.get("direction_to") or ())))
    return tuple(signs)


@dataclass
class Found:
    candidates: list[tuple[float, MapSign]]
    reason: str


def match_texts(iata: str, texts: list[str]) -> Found:
    """Read texts -> candidate positions, best first."""
    norm = [normalize(t) for t in texts]
    joined = " | ".join(norm)
    signs = map_signs(iata)

    # 1. gate codes that exist at this airport ("A1-A19" is a direction, not a location)
    gates: dict[str, list[MapSign]] = {}
    for s in signs:
        if s.kind == "gate":
            gates.setdefault(s.texts[0], []).append(s)
    ranges = _RANGE.findall(joined)
    codes = list(dict.fromkeys(f"{l}{int(n)}" for l, n in _CODE.findall(_RANGE.sub(" ", joined))))
    found = [s for code in codes for s in gates.get(code, [])]
    if len({s.texts[0] for s in found}) == 1:
        return Found([(100.0, s) for s in found], f"gate code {found[0].name}")
    if found and _neighbours([s.texts[0] for s in found]):
        # screens of A3 and A4 side by side: you are there; the first-read one is the most prominent
        return Found([(MEDIUM + 1.0, found[0])], f"neighbouring gates {[s.name for s in found]}, took the first")

    # 2. shopfronts: you stand at that venue
    if named := _best_named(norm, [s for s in signs if s.kind == "place"]):
        return named

    # 3. a direction sign naming all piers that split at a landmark (BUD: A and B -> SkyCourt)
    piers = {r[0] for r in ranges} | {r[2] for r in ranges if r[2]}
    for s in signs:
        if s.direction_to and piers >= set(s.direction_to):
            return Found([(MEDIUM + 1.0, s)], f"direction sign to piers {sorted(piers)} -> {s.name}")

    # 4. landmark lettering ("Budapest Ferihegy 2A", "SkyCourt")
    if named := _best_named(norm, [s for s in signs if s.kind == "landmark"]):
        return named

    if found:
        return Found([(100.0, s) for s in found], f"several gate codes: {[s.name for s in found]}")
    return Found([], "no known sign text")


def _neighbours(codes: list[str], span: int = 3) -> bool:
    letters = {re.match(r"[A-Z]+", c).group(0) for c in codes}
    nums = [int(re.search(r"\d+", c).group(0)) for c in codes]
    return len(letters) == 1 and max(nums) - min(nums) <= span


def _best_named(norm: list[str], pool: list[MapSign]) -> Found | None:
    """Whole-word similarity, digits must match exactly ("2A" != "2B"). The same name in several
    places (a chain shop) -> all of them are candidates."""
    scored: list[tuple[float, MapSign]] = []
    for s in pool:
        best = 0.0
        for exp in s.texts:
            for read in norm:
                if len(exp) >= MIN_LEN and len(read) >= MIN_LEN and vision._digit_tokens_ok(exp, read):
                    best = max(best, vision._similarity(exp, read))
        if best >= MEDIUM:
            scored.append((best, s))
    if not scored:
        return None
    scored.sort(key=lambda t: (-t[0], -len(t[1].texts[0])))
    top_score, top = scored[0]
    same = [(sc, s) for sc, s in scored if s.texts == top.texts or (sc >= top_score - 1 and s.name == top.name)]
    return Found(same, f"name '{top.name}' ({top_score:.0f})")


def _view(s: MapSign) -> dict:
    return {"node_id": s.node_id, "place_id": s.place_id, "name": s.name, "kind": s.kind,
            "lat": s.lat, "lon": s.lon, "floor": s.floor}


def _airport_name(iata: str) -> str:
    name = ag.config(iata).get("name") if ag.package_available(iata) else None
    name = name or (data.airport(iata) or {}).get("name") or "the airport"
    return f"{name} ({iata})"


def _read(image: bytes, mime: str, iata: str) -> list[str] | None:
    key = cache.make_key("map_locate", [hashlib.sha256(image).hexdigest(), iata])
    texts = cache.get(key)
    if texts is None:
        try:
            texts = vision.read_texts(image, mime, airport=_airport_name(iata))
        except Exception as e:  # noqa: BLE001 — vision outage / bad image: never a 500
            log.warning("map locate vision failed: %s", e)
            return None
        cache.put(key, texts, label=f"map locate {iata}: {' | '.join(texts)[:80]}")
    return texts


def locate_on_map(image: bytes, mime: str, iata: str, near: str | None = None) -> dict:
    """-> {airport, position|None, confidence, read_text, reason, candidates[]}."""
    iata = iata.upper()
    texts = _read(image, mime, iata)
    if texts is None:
        return {"airport": iata, "position": None, "confidence": "low", "read_text": "",
                "reason": "could not read the photo", "candidates": []}
    found = match_texts(iata, texts)
    cands = found.candidates
    position, confidence, reason = None, "low", found.reason

    if len(cands) == 1:
        score, sign = cands[0]
        position, confidence = sign, ("high" if score >= HIGH else "medium")
    elif cands:
        start = ag.resolve(iata, near) if near else None
        if start:
            dist = [(ag.distance_m(iata, start, s.node_id), s) for _, s in cands]
            dist = [(d, s) for d, s in dist if d is not None]
            if dist:
                position = min(dist, key=lambda t: t[0])[1]
                confidence = "medium"
                reason += f"; {len(cands)} places with this sign, took the one closest to your last position"
        if position is None:
            reason += f"; {len(cands)} places with this sign — pick one"

    log.info("map locate %s: %s -> %s (%s)", iata, texts, position.node_id if position else None, reason)
    return {
        "airport": iata,
        "position": _view(position) if position else None,
        "confidence": confidence,
        "read_text": " | ".join(texts),
        "reason": reason,
        "candidates": [_view(s) for _, s in cands[:MAX_CANDIDATES]] if position is None or len(cands) > 1 else [],
    }


def navigate(image: bytes, mime: str, iata: str, dest: str, near: str | None = None,
             accessible: bool = False) -> dict:
    """Photo + destination -> position and the route from it, in one request.
    dest="exit" -> the nearest terminal exit (after landing)."""
    result = locate_on_map(image, mime, iata, near=near)
    pos = result["position"]
    route = None
    if pos:
        origin = {key: pos[key] for key in ("lat", "lon", "floor")}
        if dest == "exit":
            route = ag.route_to_exit(iata.upper(), pos["node_id"], accessible=accessible, origin=origin)
        else:
            route = ag.route(iata.upper(), pos["node_id"], dest, accessible=accessible, origin=origin)
    return {**result, "route": route}

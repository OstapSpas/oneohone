"""Agent tools: OpenAI function specs + executor.

Trust model: every tool result is registered as a numbered source ("S1", "S2"...).
The model cites only those ids; the server maps them to real {title, url}. So the
model cannot invent a source or a URL. Actions (show_route, show_places,
open_screen) are derived from what the tools actually returned, never from text.
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from typing import Any

from app.ai import backend_bridge as back
from app.ai import complaint, rag, rights

log = logging.getLogger(__name__)

PLACE_CATEGORIES = ["food", "cafe", "toilet", "pharmacy", "gate", "info", "prm_assist", "atm", "shop",
                    "lounge", "seating", "security", "passport", "exit", "luggage_storage", "medical"]
MAX_PLACES = 6
KNOWLEDGE_K = 5


def _fn(name: str, description: str, properties: dict, required: list[str] | None = None) -> dict:
    return {"type": "function", "function": {
        "name": name, "description": description,
        "parameters": {"type": "object", "properties": properties, "required": required or []}}}


TOOL_SPECS = [
    _fn("get_flight", "Live status of a flight: status, gate, terminal, scheduled/estimated departure, "
        "boarding start, delay, distance. Use for any question about the passenger's flight.",
        {"flight_iata": {"type": "string", "description": "IATA flight number, e.g. W62269"}}, ["flight_iata"]),
    _fn("find_places", "Find places at the passenger's airport by category (restaurants, cafes, shops, info "
        "counters, luggage storage, PRM assistance...). Returns name, area, today's opening hours, open_now.",
        {"category": {"type": "string", "enum": PLACE_CATEGORIES},
         "near_node": {"type": "string", "description": "Search near this point, e.g. the passenger's gate "
                       "('A1') or a node id; omit to use the passenger's location"},
         "open_now": {"type": "boolean"}}, ["category"]),
    _fn("route_to", "Walking route to a place returned by find_places. Shows it on the passenger's map.",
        {"place_id": {"type": "string"},
         "from_node": {"type": "string", "description": "Start node; omit to use the passenger's location"},
         "accessible": {"type": "boolean", "description": "Step-free route (lifts). Always true for wheelchair users"}},
        ["place_id"]),
    _fn("search_knowledge", "Search official documents: Budapest Airport (bud.hu) services, facilities, "
        "security rules (liquids), baggage, PRM assistance, Wi-Fi, FAQ; EU Regulation 261/2004 "
        "(cancellation, delay, compensation, right to care); EU Regulation 1107/2006 (disabled / reduced "
        "mobility passengers); Your Europe guides. Write the query IN ENGLISH, short and specific.",
        {"query": {"type": "string", "description": "English search query, e.g. 'liquids hand baggage limit'"}},
        ["query"]),
    _fn("get_rights", "Passenger rights under EU261 for the passenger's flight (compensation amount, care, "
        "conditions), computed deterministically from flight status and distance.",
        {"flight_iata": {"type": "string"}}, ["flight_iata"]),
    _fn("find_hotels", "Hotels near the passenger's airport (for overnight disruption).", {}),
    _fn("route_to_exit", "After landing: the way out of the terminal (nearest exit on the airport map). "
        "Shows it on the passenger's map.",
        {"from_node": {"type": "string", "description": "Start (e.g. arrival gate 'A12'); omit if unknown"}}),
    _fn("about_sources", "Where BUD Buddy's information comes from and how reliable each source is. "
        "Call this when the passenger asks whether they can trust the answers or where the data comes from.", {}),
    _fn("write_complaint", "Prepare a complaint letter to the airline about a cancelled or delayed flight; the "
        "app shows the letter. Use only when the passenger asks for a complaint.",
        {"details": {"type": "string", "description": "What happened, in the passenger's words"}}),
]


@dataclass
class ToolContext:
    """Per-request state: passenger context in, sources/actions/places out."""
    ticket: dict | None = None
    flight: dict | None = None
    location_node: str | None = None
    needs: list[str] = field(default_factory=list)
    lang: str = "en"
    airport: str = "BUD"                  # where the passenger is; non-BUD -> that airport's OSM map

    sources: dict[str, dict] = field(default_factory=dict)   # "S1" -> {title, url, kind}
    places: dict[str, dict] = field(default_factory=dict)    # place_id -> place
    actions: list[dict] = field(default_factory=list)
    calls: list[str] = field(default_factory=list)
    rights_source_ids: list[str] = field(default_factory=list)  # added to the answer if it quotes € amounts

    @property
    def wheelchair(self) -> bool:
        return any(n.lower() in ("wheelchair", "prm", "reduced_mobility", "візок") for n in self.needs)

    def add_source(self, title: str, url: str | None, kind: str) -> str:
        for sid, s in self.sources.items():
            if s["title"] == title and s["url"] == url:
                return sid
        sid = f"S{len(self.sources) + 1}"
        self.sources[sid] = {"title": title, "url": url, "kind": kind}
        return sid

    def add_action(self, action: dict) -> None:
        if action not in self.actions:
            self.actions.append(action)

    def flight_code(self, given: str | None) -> str | None:
        return given or (self.flight or {}).get("flight_iata") or (self.ticket or {}).get("flight_iata")


# ---------------------------------------------------------------- tool implementations

def _get_flight(ctx: ToolContext, flight_iata: str | None = None) -> dict:
    code = ctx.flight_code(flight_iata)
    if not code:
        return {"error": "No flight number known. Ask the passenger for it."}
    f = back.get_flight(code, ticket=ctx.ticket)
    if not f:
        return {"error": f"Flight {code} not found."}
    origin = f.get("source", "unknown")
    f["source_id"] = ctx.add_source(f"Flight status {code} ({origin}, updated {f.get('updated_at', '?')})",
                                    None, "flight")
    status, delay = f.get("status"), f.get("delay_min") or 0
    if status == "cancelled" or (status == "delayed" and delay >= 120):
        ctx.add_action({"type": "open_screen", "screen": "disruption"})
    else:
        ctx.add_action({"type": "open_screen", "screen": "flight"})
    return f


def _map_place_view(p: dict) -> dict:
    return {"id": p["id"], "name": p.get("name"), "category": p.get("category"), "level": p.get("floor"),
            "zone": p.get("zone"), "hours": p.get("hours")}


def _find_map_places(ctx: ToolContext, category: str) -> dict:
    """Another airport: places from its OpenStreetMap package (names, levels, zones; rarely hours)."""
    from app.services import airport_graph as ag

    if not ag.package_available(ctx.airport):
        return {"places": [], "note": f"No map data for {ctx.airport}. Say so and suggest the airport's "
                                      "information desk or official website."}
    found = [p for p in ag.places(ctx.airport) if p.get("category") == category and p.get("name")]
    if not found:
        return {"places": [], "note": f"No '{category}' places on the {ctx.airport} map (OpenStreetMap)."}
    places = [_map_place_view(p) for p in found[:MAX_PLACES]]
    for p in places:
        ctx.places[p["id"]] = p
        p["source_id"] = ctx.add_source(f"OpenStreetMap – {p['name']} ({ctx.airport})", None, "place")
    ctx.add_action({"type": "show_places", "place_ids": [p["id"] for p in places]})
    return {"places": places, "note": "From OpenStreetMap: names and levels; opening hours are usually not known."}


def _find_places(ctx: ToolContext, category: str, near_node: str | None = None, open_now: bool = False) -> dict:
    if ctx.airport != "BUD":
        return _find_map_places(ctx, category)
    places = back.find_places(category=category, near_node=near_node or ctx.location_node, open_now=open_now)
    if not places:
        return {"places": [], "note": f"No '{category}' places in the airport data. Before answering, call "
                                      "search_knowledge to check the official documents (e.g. related services)."}
    places = places[:MAX_PLACES]
    for p in places:
        ctx.places[p["id"]] = p
        src = (p.get("source") or "").lower()
        title = (f"Budapest Airport – {p['name']}" if "bud.hu" in src
                 else f"Airport map data – {p['name']} ({p.get('source') or 'unverified'})")
        p["source_id"] = ctx.add_source(title, p.get("url"), "place")
    ctx.add_action({"type": "show_places", "place_ids": [p["id"] for p in places]})
    note = "Opening hours are from bud.hu and may change." if any(p.get("hours_today") for p in places) else None
    return {"places": places, "note": note}


def _route_on_map(ctx: ToolContext, place_id: str, from_node: str | None, accessible: bool) -> dict:
    from app.services import airport_graph as ag

    place = ag.place_index(ctx.airport).get(place_id) if ag.package_available(ctx.airport) else None
    if not place:
        return {"error": f"Unknown place_id '{place_id}'. Call find_places first."}
    ctx.add_action({"type": "show_route", "to_place_id": place_id})
    if not from_node:
        return {"place": _map_place_view(place),
                "note": "The passenger's position is unknown: give the level and area, and suggest the Map "
                        "tab (photo of a nearby sign) for a walking route."}
    route = ag.route(ctx.airport, from_node, place_id, accessible=accessible)
    if not route:
        return {"error": "No route found."}
    return {k: route[k] for k in ("distance_m", "minutes", "steps", "inferred_edges_used")}


def _route_to(ctx: ToolContext, place_id: str, from_node: str | None = None, accessible: bool | None = None) -> dict:
    if ctx.airport != "BUD":
        return _route_on_map(ctx, place_id, from_node, bool(accessible) or ctx.wheelchair)
    if place_id not in ctx.places and not back.get_place(place_id):
        return {"error": f"Unknown place_id '{place_id}'. Call find_places first."}
    route = back.route_to(place_id, from_node=from_node or ctx.location_node,
                          accessible=bool(accessible) or ctx.wheelchair)
    if not route:
        return {"error": "No route found."}
    ctx.add_action({"type": "show_route", "to_place_id": place_id})
    return route


def _search_knowledge(ctx: ToolContext, query: str) -> dict:
    hits = rag.retrieve(query, k=KNOWLEDGE_K)
    results = []
    for h in hits:
        sid = ctx.add_source(h["title"], h["url"], "document")
        results.append({"source_id": sid, "title": h["title"], "similarity": h["similarity"],
                        "text": h["text"]})
    return {"results": results} if results else {"results": [], "note": "Nothing found in official documents."}


def _get_rights(ctx: ToolContext, flight_iata: str | None = None) -> dict:
    code = ctx.flight_code(flight_iata)
    if not code:
        return {"error": "No flight number known."}
    try:
        r = rights.get_rights(code, ticket=ctx.ticket, flight=ctx.flight, prm=ctx.wheelchair).model_dump()
    except rights.FlightNotFound:
        return {"error": f"Flight {code} not found."}
    r["source_ids"] = [ctx.add_source(s["title"], s.get("url"), "law") for s in r.pop("sources", [])]
    ctx.rights_source_ids = r["source_ids"]
    return r


def _find_hotels(ctx: ToolContext) -> dict:
    if ctx.airport != "BUD":
        from app.services.hotels_near import hotels_near
        hotels = hotels_near(ctx.airport)
        for h in hotels:
            h["source_id"] = ctx.add_source(f"OpenStreetMap – {h.get('name')}", h.get("url"), "hotel")
        return {"hotels": hotels[:5]} if hotels else {"hotels": [], "note": f"No hotel data for {ctx.airport}."}
    hotels = back.find_hotels()
    if not hotels:
        return {"hotels": [], "note": "No hotel data available."}
    for h in hotels:
        h["source_id"] = ctx.add_source(f"Hotel: {h.get('name')}", h.get("url"), "hotel")
    return {"hotels": hotels[:5]}


def _route_to_exit(ctx: ToolContext, from_node: str | None = None) -> dict:
    from app.services import airport_graph as ag

    if not ag.package_available(ctx.airport) or not ag.exits(ctx.airport):
        return {"error": f"No terminal exits known for {ctx.airport}. Suggest following the exit signs "
                         "and asking the information desk."}
    sid = ctx.add_source(f"OpenStreetMap – terminal map ({ctx.airport})", None, "place")
    ctx.add_action({"type": "show_route", "to_place_id": "exit"})
    if not from_node:
        return {"source_id": sid, "exits_on_map": len(ag.exits(ctx.airport)),
                "note": "Start unknown: tell them the nearest exit is shown in the Map tab (a photo of a "
                        "nearby sign or gate number gives the walking route)."}
    route = ag.route_to_exit(ctx.airport, from_node, accessible=ctx.wheelchair)
    if not route:
        return {"error": "No route to an exit from there."}
    return {"source_id": sid, **{k: route[k] for k in ("distance_m", "minutes", "steps", "inferred_edges_used")}}


DATA_SOURCES = [
    ("Budapest Airport official website (bud.hu)", "https://www.bud.hu/en", "document",
     "Official airport information: services, facilities, opening hours, security rules, baggage, PRM "
     "assistance. Collected from bud.hu; opening hours can change at short notice."),
    ("EU Regulation 261/2004 (EUR-Lex)", "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32004R0261",
     "law", "Official legal text on cancellation, delay, compensation and the right to care. Compensation "
     "amounts are calculated by program code from Article 7, not generated by AI."),
    ("EU Regulation 1107/2006 (EUR-Lex)", "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32006R1107",
     "law", "Official legal text on free assistance for disabled persons and persons with reduced mobility."),
    ("Your Europe – Air passenger rights (European Commission)",
     "https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm", "document",
     "The EU's official plain-language guide to air passenger rights."),
]


def _about_sources(ctx: ToolContext) -> dict:
    out = [{"source_id": ctx.add_source(t, u, k), "name": t, "what": w} for t, u, k, w in DATA_SOURCES]
    flight_origin = back.origin("get_flight")
    out.append({"name": "Flight status", "what": (
        "Demo data (mock) — not a live feed." if flight_origin == "mock" else
        "Live flight data provider, cached for a few minutes; gates and times can change — check airport screens.")})
    return {"sources": out, "how_answers_work": (
        "Every answer is built only from these sources via tools; each statement lists its source. "
        "Confidence: high = direct official source, medium = source may be outdated (opening hours, flight "
        "status), low = no source found (then we send you to the information counter).")}


def _write_complaint(ctx: ToolContext, details: str | None = None) -> dict:
    if not ctx.ticket or not ctx.flight:
        return {"error": "Need the passenger's ticket and flight to draft a complaint. "
                         "Tell them to use the 'Write a complaint' button on the disruption screen."}
    from app.models.schemas import ComplaintRequest
    req = ComplaintRequest(ticket=ctx.ticket, flight=ctx.flight, lang=ctx.lang, details=details)
    ctx.add_action({"type": "open_screen", "screen": "disruption"})
    letter = complaint.write_complaint(req)
    # the letter contains name + PNR: never hand it back to the LLM, the app shows it
    return {"status": "ready", "shown_in_app": "disruption screen -> complaint",
            "compensation_eur": letter.compensation_eur, "claim_url": letter.claim_url,
            "note": "Tell the passenger the letter is ready in the app; do not write the letter in chat."}


_IMPL = {
    "get_flight": _get_flight, "find_places": _find_places, "route_to": _route_to,
    "route_to_exit": _route_to_exit,
    "search_knowledge": _search_knowledge, "get_rights": _get_rights,
    "find_hotels": _find_hotels, "write_complaint": _write_complaint, "about_sources": _about_sources,
}


def run_tool(ctx: ToolContext, name: str, arguments: str | dict | None) -> str:
    """Execute one tool call; always returns a JSON string (errors included) for the model."""
    ctx.calls.append(name)
    try:
        args = json.loads(arguments) if isinstance(arguments, str) and arguments.strip() else (arguments or {})
        if name not in _IMPL:
            raise KeyError(f"unknown tool {name}")
        result: Any = _IMPL[name](ctx, **args)
    except Exception as e:  # noqa: BLE001 — the model should see the error and recover
        log.warning("tool %s failed: %s", name, e)
        result = {"error": f"{type(e).__name__}: {e}"}
    return json.dumps(result, ensure_ascii=False, default=str)

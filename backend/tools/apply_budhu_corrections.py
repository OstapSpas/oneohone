"""Correct data/places.json, nodes.json and signs.json against bud.hu (idempotent).

Why: several places were labelled source "bud.hu" but are not on bud.hu or differ from it
(a landside "Pharmacy 07:00-21:00" — bud.hu lists no pharmacy; luggage storage "24/7" —
bud.hu says 06:00-22:00), and some venues were invented placeholders. The assistant
quotes these as official facts, so they must match the official source.

What it does:
  - removes the pharmacy (not on bud.hu); relabels its graph node, drops its sign
  - replaces placeholder / unverified venues with REAL bud.hu venues from the same area
    (name, category, official hours, bud.hu page) — the dot on the map is approximate
    until Front 2 places it
  - fixes facilities (information counters, PRM call points, luggage storage, first aid,
    money exchange, lounge) to bud.hu wording and hours; unverified "24/7" removed
  - adds `url` (the bud.hu page) so answers can link to the source

Source of venue data: app/ai/knowledge/bud_venues.json (scraped from bud.hu,
scripts/build_knowledge.py). Run from backend/:  python tools/apply_budhu_corrections.py
"""
from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
VENUES = ROOT / "app" / "ai" / "knowledge" / "bud_venues.json"

FACILITIES_URL = "https://www.bud.hu/en/practical-experience/useful-tips/services-facilities/facilities"
PRM_URL = "https://www.bud.hu/en/practical-experience/assistance/traveling-with-reduced-mobility"
LOUNGES_URL = "https://www.bud.hu/en/shopping-services/services-at-the-airport/lounges"
APPROX = "position on the map approximate"

# old place id -> (new id, bud.hu venue name, category)
VENUE_SWAPS = {
    "cafe_costa_skycourt": ("cafe_starbucks_skycourt", "Starbucks - Skycourt", "cafe"),
    "food_negroni_pa": ("food_bottega_2a", "Bottega Prosecco Bar", "food"),
    "food_burger_pb": ("food_negroni_2b", "Negroni 2B", "food"),
    "food_mezzanine": ("food_leroy_skycourt", "Leroy", "food"),
    "cafe_landside": ("cafe_soho_2a", "SOHO Coffee", "cafe"),
    "bar_wine_sky": ("food_olearys_skycourt", "O’ Learys", "food"),
    "shop_duty_sky": ("shop_heinemann_skycourt", "Heinemann Duty Free - SkyCourt", "shop"),
    "shop_news_pa": ("shop_budapest_to_go_2a", "Budapest to Go Souvenir", "shop"),
}

# place id -> fields to set (facilities, wording and hours as on bud.hu)
FACILITY_FIXES = {
    "info_sky": {"name": "Information counter (SkyCourt)", "hours": None, "url": FACILITIES_URL,
                 "description": "Airport staff answer questions (bud.hu)."},
    "info_land": {"id": "info_t2b", "name": "Information counter (Terminal 2B departure hall)", "node_id": "land_b",
                  "hours": None, "url": FACILITIES_URL, "description": "Airport staff answer questions (bud.hu)."},
    "prm_land": {"name": "PRM call point (landside)", "hours": None, "url": PRM_URL,
                 "description": "16 call points in both terminals: press the button to request free assistance "
                                "(EU 1107/2006)."},
    "prm_sky": {"name": "PRM call point (SkyCourt)", "hours": None, "url": PRM_URL,
                "description": "Press the button to request free assistance (EU 1107/2006)."},
    "luggage_storage": {"name": "Baggage storage (Excess Baggage Company)", "hours": "06:00-22:00",
                        "url": FACILITIES_URL,
                        "description": "06:00-22:00 daily; from 2,750 HUF/item for 4 h. Out of hours: Terminal 2B "
                                       "departure level, baggage wrapping unit (bud.hu)."},
    "medical_land": {"name": "First aid (ask terminal staff, doctor on duty)", "hours": None, "url": FACILITIES_URL,
                     "description": "If you are unwell, contact terminal operation staff; they call the doctor on "
                                    "duty (bud.hu)."},
    "exchange_land": {"name": "Money exchange (Interchange)", "source": "bud.hu", "hours": None,
                      "url": FACILITIES_URL, "description": "Opening hours differ by counter — see bud.hu."},
    "lounge_sky": {"id": "lounge_skycourt", "name": "SkyCourt Lounge", "source": "bud.hu", "hours": None,
                   "url": LOUNGES_URL, "description": "Business lounge in the SkyCourt (bud.hu)."},
}

REMOVE_PLACES = {"pharmacy"}


def dump_rows(doc: dict, key: str) -> str:
    """Keep the files' style: one compact object per line in the `key` array."""
    parts = []
    for k, v in doc.items():
        if k == key:
            rows = ",\n".join("    " + json.dumps(x, ensure_ascii=False) for x in v)
            parts.append(f'  "{k}": [\n{rows}\n  ]')
        else:
            parts.append("  " + json.dumps(k) + ": " + json.dumps(v, ensure_ascii=False, indent=2).replace("\n", "\n  "))
    return "{\n" + ",\n".join(parts) + "\n}\n"


def typical_hours(weekly: dict) -> str | None:
    values = [h for h in weekly.values() if h]
    return Counter(values).most_common(1)[0][0] if values else None


def main() -> None:
    venues = {v["name"]: v for v in json.loads(VENUES.read_text(encoding="utf-8"))}
    pf = DATA / "places.json"
    pdoc = json.loads(pf.read_text(encoding="utf-8"))
    out, changed = [], []
    for p in pdoc["places"]:
        pid = p["id"]
        if pid in REMOVE_PLACES:
            changed.append(f"removed {pid}")
            continue
        if pid in VENUE_SWAPS:
            new_id, name, cat = VENUE_SWAPS[pid]
            v = venues[name]
            area = v["area"].replace("Terminál", "Terminal")
            p = {k: p[k] for k in ("node_id", "x", "y", "floor", "zone", "accessible")} | {
                "id": new_id, "name": name, "category": cat, "hours": typical_hours(v["hours"]),
                "source": "bud.hu", "url": v["url"],
                "description": f"{v.get('category') or cat.title()}, {area} (bud.hu); {APPROX}",
            }
            changed.append(f"{pid} -> {new_id} ({name})")
        elif pid in FACILITY_FIXES:
            was_osm = "osm" in (p.get("source") or "").lower()
            p = {**p, "source": "bud.hu", **FACILITY_FIXES[pid]}
            if was_osm:  # the OSM object's coordinates no longer describe this record
                p = {k: v for k, v in p.items() if k not in ("lat", "lon", "osm_id")}
            changed.append(f"fixed {pid}")
        out.append({k: v for k, v in p.items() if not (k in ("lat", "lon", "osm_id") and pid in VENUE_SWAPS)})
    pdoc["places"] = out
    pf.write_text(json.dumps(pdoc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    nf = DATA / "nodes.json"  # text replace: keeps the file's hand-aligned columns
    ntext = nf.read_text(encoding="utf-8")
    if '"label": "Аптека"' in ntext:
        nf.write_text(ntext.replace('"label": "Аптека"', '"label": "Landside — біля контролю безпеки"'),
                      encoding="utf-8")
        changed.append("node pharm_n relabelled")

    sf = DATA / "signs.json"
    sdoc = json.loads(sf.read_text(encoding="utf-8"))
    signs = []
    for s in sdoc["signs"]:
        if s["node_id"] == "pharm_n" and "PHARMACY" in s["expected_texts"]:
            changed.append("sign pharm_n removed")
            continue
        if "COSTA" in s["expected_texts"]:
            s = {**s, "expected_texts": ["STARBUCKS", "STARBUCKS COFFEE"]}
            changed.append("sign COSTA -> STARBUCKS")
        signs.append(s)
    sdoc["signs"] = signs
    sf.write_text(dump_rows(sdoc, "signs"), encoding="utf-8")

    print("\n".join(changed) or "nothing to change (already applied)")


if __name__ == "__main__":
    main()

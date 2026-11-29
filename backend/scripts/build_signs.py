"""Build the PROVISIONAL sign registry for "Where am I?" -> app/ai/signs.json.

    {node_id, kind, name, expected_texts[], place_id?, source}

Sources: gates from OpenStreetMap (aeroway=gate, ref), venues from
knowledge/bud_venues.json, plus terminal landmarks and lounges from bud.hu.

node_id format (proposal, to agree with Front 2 / Backend):
    gate_A12, terminal_2a, terminal_2b, skycourt, passport_control, security,
    place_<place_id>   (place_id = slug of the bud.hu name, same as mocks.find_places)
Replace this file with Front 2's real list when the map graph exists.

Run from backend/:  python scripts/build_signs.py
"""
from __future__ import annotations

import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "ai" / "signs.json"
VENUES = ROOT / "app" / "ai" / "knowledge" / "bud_venues.json"
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
BBOX = "47.41,19.22,47.46,19.30"  # Budapest Ferenc Liszt International Airport
UA = "BUDBuddy-hackathon/0.1 (educational project)"

LANDMARKS = [
    ("terminal_2a", "landmark", "Terminal 2A",
     ["Terminal 2A", "Terminál 2A", "Ferihegy 2A", "Budapest Ferihegy 2A", "bud terminal 2a"]),
    ("terminal_2b", "landmark", "Terminal 2B",
     ["Terminal 2B", "Terminál 2B", "Ferihegy 2B", "Budapest Ferihegy 2B", "bud terminal 2b"]),
    ("skycourt", "landmark", "SkyCourt", ["SkyCourt", "Sky Court"]),
    ("passport_control", "landmark", "Passport control", ["Passport control", "Útlevélkezelés", "Útlevél-ellenőrzés"]),
    ("security", "landmark", "Security screening", ["Security", "Security check", "Biztonsági ellenőrzés"]),
    ("lounge_skycourt", "lounge", "SkyCourt Lounge", ["SkyCourt Lounge"]),
    ("lounge_mastercard", "lounge", "Mastercard Airport Lounge", ["Mastercard Airport Lounge", "Mastercard Lounge"]),
    ("lounge_plaza_premium", "lounge", "Plaza Premium Lounge", ["Plaza Premium Lounge"]),
]


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", s.lower().replace("’", "")).strip("_")


def osm_gates() -> list[str]:
    q = f'[out:json][timeout:60];(node["aeroway"="gate"]({BBOX});way["aeroway"="gate"]({BBOX}););out tags;'
    data = urllib.parse.urlencode({"data": q}).encode()
    for url in OVERPASS:
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
            elements = json.load(urllib.request.urlopen(req, timeout=90))["elements"]
            refs = {e["tags"].get("ref", "") for e in elements}
            # passenger gates only: A/B + number (numeric refs = closed Terminal 1, "A12-A25" = group)
            return sorted((r for r in refs if re.fullmatch(r"[AB]\d{1,2}", r)),
                          key=lambda r: (r[0], int(r[1:])))
        except Exception as e:  # noqa: BLE001
            print(f"overpass {url} failed: {e}", file=sys.stderr)
    raise SystemExit("all Overpass endpoints failed")


def brand(name: str) -> str:
    """'WHSmith 2B - Departure Hall' -> 'WHSmith', 'Cafe Frei - Pier 1' -> 'Cafe Frei'."""
    b = re.split(r"\s+[-–]\s+|\s+(?:T?2[AB]|Pier \d|SkyCourt|Skycourt)\b", name)[0]
    return b.strip()


def main() -> None:
    signs = [{"node_id": f"gate_{g}", "kind": "gate", "name": f"Gate {g}",
              "expected_texts": [g, f"Gate {g}"], "source": "OpenStreetMap"} for g in osm_gates()]
    signs += [{"node_id": n, "kind": k, "name": name, "expected_texts": t, "source": "bud.hu"}
              for n, k, name, t in LANDMARKS]
    for v in json.loads(VENUES.read_text(encoding="utf-8")):
        pid = slug(v["name"])
        texts = list(dict.fromkeys([v["name"], brand(v["name"])]))
        signs.append({"node_id": f"place_{pid}", "kind": v["kind"], "name": v["name"],
                      "area": v["area"], "expected_texts": texts, "place_id": pid, "source": "bud.hu"})
    OUT.write_text(json.dumps(signs, ensure_ascii=False, indent=1), encoding="utf-8")
    kinds = {}
    for s in signs:
        kinds[s["kind"]] = kinds.get(s["kind"], 0) + 1
    print(f"{len(signs)} signs -> {OUT}  {kinds}", file=sys.stderr)


if __name__ == "__main__":
    main()

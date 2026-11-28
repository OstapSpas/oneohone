"""Build the RAG knowledge base in app/ai/knowledge/ from official sources.

Sources:
  - bud.hu (Inertia.js site: page data is JSON in the `data-page` attribute)
  - EU 261/2004 and EU 1107/2006 via the EU Publications Office (Cellar);
    eur-lex.europa.eu blocks scripted requests, but cites stay on EUR-Lex URLs
  - Your Europe (europa.eu) air passenger rights + reduced mobility

Every output file is markdown with `title`, `url`, `source`, `fetched` frontmatter.
Sections start with `## `; a section may override its url with `<!-- url: ... -->`.

Run from backend/:  python scripts/build_knowledge.py
Stdlib only.
"""
from __future__ import annotations

import datetime as dt
import html
import json
import re
import sys
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "app" / "ai" / "knowledge"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
TODAY = dt.date.today().isoformat()

BUD = "https://www.bud.hu"
BUD_PAGES = [
    "/en/practical-experience/useful-tips/services-facilities/facilities",
    "/en/practical-experience/useful-tips/services-facilities/services",
    "/en/practical-experience/assistance/traveling-with-reduced-mobility",
    "/en/practical-experience/assistance/traveling-with-children",
    "/en/flight-and-travel-information/travel/security-screening",
    "/en/flight-and-travel-information/travel/all-about-bagggage-en",
    "/en/flight-and-travel-information/travel/check-in-information",
    "/en/flight-and-travel-information/travel/passport-control",
    "/en/flight-and-travel-information/travel/flying-step-by-step",
    "/en/practical-experience/useful-tips/wi-fi",
    "/en/practical-experience/useful-tips/frequently-asked-questions",
    "/en/practical-experience/useful-tips/frequently-asked-questions/frequently-asked-questions-flight-information",
    "/en/practical-experience/useful-tips/air-passenger-rights",
    "/en/practical-experience/useful-tips/contacts",
    "/en/shopping-services/services-at-the-airport/lounges",
]
BUD_LISTINGS = {
    "restaurants": "/en/shopping-services/at-the-airport/restaurants",
    "shops": "/en/shopping-services/at-the-airport/shops",
}

CELLAR = "https://publications.europa.eu/resource/celex/"
EU_DOCS = {
    "eu261": ("32004R0261", "EU Regulation 261/2004 (air passenger rights: denied boarding, cancellation, delay)"),
    "eu1107": ("32006R1107", "EU Regulation 1107/2006 (rights of disabled persons and persons with reduced mobility in air travel)"),
}
EURLEX = "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:"

YOUR_EUROPE = {
    "youreurope_air": "https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm",
    "youreurope_reduced_mobility": "https://europa.eu/youreurope/citizens/travel/transport-disability/reduced-mobility/index_en.htm",
}


# ---------------------------------------------------------------- helpers

def fetch(url: str, accept: str = "text/html") -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept, "Accept-Language": "en"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8")


def clean(s: str) -> str:
    s = html.unescape(s).replace("\xa0", " ")
    return re.sub(r"[ \t]+", " ", s).strip()


def html_to_lines(s: str) -> list[str]:
    s = re.sub(r"(?i)<br\s*/?>|</p>|</li>|</h\d>|</tr>|</div>|</dt>|</dd>", "\n", s)
    s = re.sub(r"(?i)<li[^>]*>", "- ", s)
    s = re.sub(r"(?i)</t[dh]>", " | ", s)
    s = re.sub(r"<[^>]+>", "", s)
    return [ln for ln in (clean(x) for x in s.split("\n")) if ln]


def write_doc(name: str, title: str, url: str, source: str, body: str) -> None:
    fm = f"---\ntitle: {title}\nurl: {url}\nsource: {source}\nfetched: {TODAY}\n---\n\n"
    (OUT / f"{name}.md").write_text(fm + body.strip() + "\n", encoding="utf-8")
    print(f"  {name}.md  {len(body):>6} chars", file=sys.stderr)


# ---------------------------------------------------------------- bud.hu

def bud_page_json(path: str) -> dict:
    s = fetch(BUD + path)
    m = re.search(r'data-page="([^"]*)"', s)
    if not m:
        raise RuntimeError(f"no Inertia data on {path}")
    return json.loads(html.unescape(m.group(1)))


_SKIP_TREE = {"menu", "menus", "footer", "header", "navigation", "translations", "ziggy",
              "auth", "flash", "errors", "breadcrumbs", "seo", "meta", "tagmanager_id", "site_name"}
_SKIP_KEYS = {"url", "slug", "image", "src", "id", "uuid", "href", "link", "icon", "created_at",
              "updated_at", "type", "component", "version", "locale", "alt", "displayComponent",
              "dateRss", "date", "robots", "environment"}
_NOISE = {"transparent", "accordion", "all", "production", "index, follow", "contentsRecommendation",
          "categoryRecomendation", "categoryRecommendation", "Show on map", "Media"}


def _walk(o, acc: list[str], key=None) -> None:
    if isinstance(o, dict):
        # a content block (title + body/items) becomes its own "## " section
        title = o.get("title")
        is_block = isinstance(title, str) and any(k in o for k in ("body", "items", "content", "lead"))
        if is_block:
            acc.append("## " + clean(re.sub(r"<[^>]+>", "", title)))
        for k, v in o.items():
            if k in _SKIP_TREE or "menu" in k.lower() or "footer" in k.lower():
                continue
            if is_block and k == "title":
                continue
            _walk(v, acc, k)
    elif isinstance(o, list):
        for v in o:
            _walk(v, acc, key)
    elif isinstance(o, str) and key not in _SKIP_KEYS and not o.startswith(("http", "/")):
        acc.extend(html_to_lines(o))


def _is_noise(ln: str) -> bool:
    return (ln in _NOISE or len(ln) < 3
            or re.fullmatch(r"\.[a-z]+-\d+", ln) is not None       # .gallery-75, .module-445
            or re.fullmatch(r"[a-z_]+", ln) is not None              # css-ish / tag tokens
            or re.fullmatch(r"[\w-]+\.(jpe?g|png|svg|webp)", ln, re.I) is not None)


def build_bud_page(path: str) -> None:
    d = bud_page_json(path)
    page = d["props"].get("page", {})
    title = clean(page.get("title") or path.rsplit("/", 1)[-1])
    acc: list[str] = []
    _walk(d["props"], acc)
    lines: list[str] = []
    for ln in acc:
        if not _is_noise(ln.removeprefix("## ")) and ln not in lines[-3:]:
            lines.append(ln)
    # drop headings with no text under them
    lines = [ln for i, ln in enumerate(lines)
             if not (ln.startswith("## ") and (i + 1 == len(lines) or lines[i + 1].startswith("## ")))]
    first = lines[0].removeprefix("## ") if lines else ""
    if first and re.fullmatch(r"[a-z0-9-]+", title):  # CMS slug instead of a real title
        title = first
    if first == title:
        lines = lines[1:]
    name = "bud_" + path.rstrip("/").rsplit("/", 1)[-1].replace("-en", "").replace("-", "_")
    write_doc(name, f"Budapest Airport – {title}", BUD + path, "bud.hu", "\n".join(lines))


def _area(a: str | None) -> str:
    return (a or "unknown location").replace("Terminál", "Terminal")


def build_bud_listing(kind: str, path: str) -> list[dict]:
    venues, p = [], 1
    while True:
        d = bud_page_json(f"{path}?page={p}")
        items = d["props"]["page"].get("items") or {}
        for x in items.get("data", []):
            days = (x.get("opening_hours") or {}).get("days") or {}
            venues.append({
                "kind": kind[:-1],
                "name": clean(x["title"]),
                "area": _area(x.get("area")),
                "category": x.get("subCategory"),
                "how_to_get_there": clean(x["how_to_get_there"]) if x.get("how_to_get_there") else None,
                "hours": {k: v.get("hours") for k, v in days.items()},
                "url": x.get("url"),
            })
        if p >= (items.get("last_page") or 1):
            break
        p += 1

    sections = []
    for v in venues:
        hours = ", ".join(f"{k.capitalize()} {h}" for k, h in v["hours"].items() if h) or "not listed"
        lines = [f"## {v['name']}", f"<!-- url: {v['url']} -->",
                 f"{v['name']} is a {(v['category'] or kind[:-1]).lower()} ({kind[:-1]}) at Budapest Airport, located in {v['area']}.",
                 f"Opening hours: {hours}."]
        if v["how_to_get_there"]:
            lines.append(f"How to get there: {v['how_to_get_there']}")
        sections.append("\n".join(lines))
    intro = (f"List of {kind} at Budapest Airport (BUD) with location and weekly opening hours, "
             f"as published on bud.hu on {TODAY}. Opening hours may change.")
    write_doc(f"bud_{kind}", f"Budapest Airport – {kind.capitalize()}", BUD + path, "bud.hu",
              intro + "\n\n" + "\n\n".join(sections))
    return venues


# ---------------------------------------------------------------- EU law

def _paragraphs(s: str) -> list[str]:
    body = re.search(r"(?is)<body.*?</body>", s).group(0)
    body = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", body)
    paras = [clean(re.sub(r"<[^>]+>", " ", p)) for p in re.findall(r"(?is)<p[^>]*>(.*?)</p>", body)]
    paras = [re.sub(r"\s+", " ", p) for p in paras if p.strip()]
    merged: list[str] = []
    for p in paras:  # glue list markers ("—", "(a)") rendered in their own cell to the next paragraph
        if merged and re.fullmatch(r"—|-|\([a-z]{1,4}\)|\d+\.", merged[-1]):
            merged[-1] = f"{merged[-1]} {p}"
        else:
            merged.append(p)
    return merged


def build_eu(name: str, celex: str, title: str) -> None:
    accept = "application/xhtml+xml" if celex == "32006R1107" else "text/html"
    paras = _paragraphs(fetch(CELLAR + celex, accept=accept))
    short = title.split(" (")[0]
    sections: list[list[str]] = [[f"## {short} – Recitals"]]
    i = 0
    while i < len(paras):
        p = paras[i]
        m = re.fullmatch(r"(Article \d+|ANNEX [IVX]+)", p)
        if m and i + 1 < len(paras):
            sections.append([f"## {short}, {p.replace('ANNEX', 'Annex')} – {paras[i + 1]}"])
            i += 2
            continue
        sections[-1].append(p)
        i += 1
    # keep only recitals from the preamble (drop OJ header boilerplate)
    rec = [ln for ln in sections[0][1:] if re.match(r"\(\d+\)", ln)]
    sections[0] = sections[0][:1] + rec
    body = "\n\n".join("\n".join(s) for s in sections if len(s) > 1)
    write_doc(name, title, EURLEX + celex, "EUR-Lex", body)


# ---------------------------------------------------------------- Your Europe

def build_your_europe(name: str, url: str) -> None:
    s = fetch(url)
    main = re.search(r"(?is)<main.*?</main>", s).group(0)
    main = re.sub(r"(?is)<(script|style|nav|form|button|footer|aside)[^>]*>.*?</\1>", " ", main)
    main = re.sub(r"(?is)<h[1-4][^>]*>(.*?)</h[1-4]>", lambda m: "\n## " + clean(re.sub(r"<[^>]+>", "", m.group(1))) + "\n", main)
    lines = html_to_lines(main)
    title = lines[0].lstrip("# ").strip() if lines else name
    stop = ("Share this page", "Need assistance", "Related links", "Last checked", "Was this page helpful")
    out: list[str] = []
    for ln in lines[1:]:
        if ln.lstrip("# ").startswith(stop):
            break
        out.append(ln if not ln.startswith("## ") else "\n" + ln)
    write_doc(name, f"Your Europe – {title}", url, "europa.eu (Your Europe)", "\n".join(out))


# ---------------------------------------------------------------- main

def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    print("bud.hu pages", file=sys.stderr)
    for p in BUD_PAGES:
        build_bud_page(p)
    print("bud.hu listings", file=sys.stderr)
    venues = []
    for kind, path in BUD_LISTINGS.items():
        venues += build_bud_listing(kind, path)
    (OUT / "bud_venues.json").write_text(json.dumps(venues, ensure_ascii=False, indent=1), encoding="utf-8")
    print("EU law", file=sys.stderr)
    for name, (celex, title) in EU_DOCS.items():
        build_eu(name, celex, title)
    print("Your Europe", file=sys.stderr)
    for name, url in YOUR_EUROPE.items():
        build_your_europe(name, url)


if __name__ == "__main__":
    main()

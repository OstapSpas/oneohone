"""Knowledge base search over app/ai/knowledge/*.md.

Lexical BM25 in pure Python: the corpus is small (~150 chunks), it costs no API
calls (rate limits!) and needs no embedding endpoint. The corpus is English, so
the agent should call `retrieve` with an English query (say so in the tool
description); the answer is still written in the user's language.

    retrieve("pharmacy opening hours", k=4) -> [{text, title, url, score}]

Rebuild the corpus with `python scripts/build_knowledge.py`.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

KNOWLEDGE_DIR = Path(__file__).parent / "knowledge"

CHUNK_CHARS = 2000      # ~500 tokens
OVERLAP_LINES = 2
K1, B = 1.5, 0.75

_STOP = set("""a an and are as at be by can do does for from has have how i if in is it its
me my of on or our so than that the their them there these they this to was we were what when
where which who will with you your yours not no any all may also into about up out""".split())

# tiny query expansion for vocabulary the docs use differently
_SYNONYMS = {
    "luggage": ["baggage"], "baggage": ["luggage"], "bag": ["baggage"],
    "left": ["storage"], "store": ["storage"], "leave": ["storage"],
    "wheelchair": ["reduced", "mobility", "prm", "assistance"],
    "disabled": ["reduced", "mobility", "prm"], "disability": ["reduced", "mobility", "prm"],
    "eat": ["restaurant", "food"], "food": ["restaurant", "cafe"], "coffee": ["cafe"],
    "drink": ["bar", "cafe"], "liquid": ["liquids", "100", "ml"], "wifi": ["wi", "fi", "internet"],
    "doctor": ["medical", "first", "aid"], "sick": ["medical", "unwell", "first", "aid"],
    "pharmacy": ["medicine", "medical"], "baby": ["nursing", "children"],
    "cancelled": ["cancellation"], "canceled": ["cancellation"], "late": ["delay"],
    "compensation": ["compensation", "eur"], "entitled": ["right", "rights"],
    "desk": ["counter"], "help": ["assistance"], "much": ["quantity", "maximum"],
    "many": ["quantity", "maximum"], "allowed": ["permitted"], "take": ["carry"],
}


@dataclass(frozen=True)
class Chunk:
    text: str
    title: str
    url: str
    tokens: tuple[str, ...]


def _stem(w: str) -> str:
    for suf in ("ations", "ation", "ings", "ing", "ies", "ed", "es", "s"):
        if len(w) > len(suf) + 3 and w.endswith(suf):
            return w[: -len(suf)] + ("y" if suf == "ies" else "")
    return w


def tokenize(text: str) -> list[str]:
    return [_stem(w) for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in _STOP]


def _parse(path: Path) -> tuple[dict, str]:
    raw = path.read_text(encoding="utf-8")
    meta: dict = {}
    if raw.startswith("---"):
        _, fm, raw = raw.split("---", 2)
        for line in fm.strip().splitlines():
            k, _, v = line.partition(":")
            meta[k.strip()] = v.strip()
    return meta, raw.strip()


def _split_sections(body: str) -> list[tuple[str | None, str | None, list[str]]]:
    """-> [(heading, url_override, lines)]"""
    sections: list[tuple[str | None, str | None, list[str]]] = [(None, None, [])]
    for line in body.splitlines():
        if line.startswith("## "):
            sections.append((line[3:].strip(), None, []))
        elif m := re.fullmatch(r"<!-- url: (\S+) -->", line.strip()):
            h, _, lines = sections[-1]
            sections[-1] = (h, m.group(1), lines)
        elif line.strip():
            sections[-1][2].append(line.strip())
    return [s for s in sections if s[2]]


def _chunk_lines(lines: list[str]) -> list[list[str]]:
    chunks, cur, size = [], [], 0
    for ln in lines:
        if cur and size + len(ln) > CHUNK_CHARS:
            chunks.append(cur)
            cur = cur[-OVERLAP_LINES:] if OVERLAP_LINES else []
            size = sum(len(x) for x in cur)
        cur.append(ln)
        size += len(ln)
    if cur:
        chunks.append(cur)
    return chunks


def load_chunks(directory: Path = KNOWLEDGE_DIR) -> list[Chunk]:
    out: list[Chunk] = []
    for path in sorted(directory.glob("*.md")):
        meta, body = _parse(path)
        doc_title, doc_url = meta.get("title", path.stem), meta.get("url", "")
        for heading, url, lines in _split_sections(body):
            title = heading if heading and heading.startswith(("EU ", "Your Europe")) else (
                f"{doc_title} – {heading}" if heading else doc_title)
            for part in _chunk_lines(lines):
                text = "\n".join(part)
                # section titles are a strong signal ("Article 9 – Right to care",
                # "Information counter"): index their words with double weight
                tokens = tokenize(heading or "") * 2 + tokenize(doc_title + "\n" + text)
                out.append(Chunk(text, title, url or doc_url, tuple(tokens)))
    return out


class BM25Index:
    def __init__(self, chunks: list[Chunk]):
        self.chunks = chunks
        self.tf = [Counter(c.tokens) for c in chunks]
        self.len = [len(c.tokens) for c in chunks]
        self.avg = sum(self.len) / max(len(chunks), 1)
        df = Counter(t for tf in self.tf for t in tf)
        n = len(chunks)
        self.idf = {t: math.log(1 + (n - d + 0.5) / (d + 0.5)) for t, d in df.items()}

    def search(self, query: str, k: int = 4) -> list[tuple[float, Chunk]]:
        q = tokenize(query)
        q += [_stem(s) for w in re.findall(r"[a-z0-9]+", query.lower()) for s in _SYNONYMS.get(w, [])]
        weights = Counter(q)
        scored = []
        for i, tf in enumerate(self.tf):
            s = 0.0
            for t, qw in weights.items():
                f = tf.get(t)
                if f:
                    s += qw * self.idf[t] * f * (K1 + 1) / (f + K1 * (1 - B + B * self.len[i] / self.avg))
            if s > 0:
                scored.append((s, self.chunks[i]))
        scored.sort(key=lambda x: -x[0])
        return scored[:k]


@lru_cache(maxsize=1)
def _index() -> BM25Index:
    return BM25Index(load_chunks())


def retrieve(query: str, k: int = 4) -> list[dict]:
    """Top-k chunks: [{text, title, url, score}] (score: raw BM25, higher = better)."""
    return [
        {"text": c.text, "title": c.title, "url": c.url, "score": round(s, 2)}
        for s, c in _index().search(query, k)
    ]

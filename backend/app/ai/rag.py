"""Knowledge base search over app/ai/knowledge/*.md — hybrid BM25 + embeddings.

    retrieve("pharmacy opening hours", k=4) -> [{text, title, url, score, similarity}]

- BM25 (pure Python, offline) catches exact terms: "100 ml", "Article 7", "Wi-Fi".
- bge-m3 embeddings (multilingual) catch meaning and non-English queries
  ("де поїсти біля гейта?"). Chunk vectors are computed once and cached in
  knowledge/embeddings.npz (rebuilt automatically when the corpus changes).
- Ranks are merged with reciprocal rank fusion. `similarity` is the cosine of
  the query to the chunk (0..1) — use it for confidence; None in BM25-only mode.
- If the embedding API is down, retrieval silently falls back to BM25.

Rebuild the corpus with `python scripts/build_knowledge.py`, then
`python -m app.ai.rag` to refresh the embedding cache.
"""
from __future__ import annotations

import hashlib
import logging
import math
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np

log = logging.getLogger(__name__)

KNOWLEDGE_DIR = Path(__file__).parent / "knowledge"
EMBED_CACHE = KNOWLEDGE_DIR / "embeddings.npz"
RRF_K = 60
CANDIDATES = 20

CHUNK_CHARS = 1000      # ~250 tokens: small chunks keep one rule per chunk
OVERLAP_LINES = 1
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
    seen: set[str] = set()  # bud.hu repeats blocks across pages -> keep the first copy
    for path in sorted(directory.glob("*.md")):
        meta, body = _parse(path)
        doc_title, doc_url = meta.get("title", path.stem), meta.get("url", "")
        for heading, url, lines in _split_sections(body):
            title = heading if heading and heading.startswith(("EU ", "Your Europe")) else (
                f"{doc_title} – {heading}" if heading else doc_title)
            for part in _chunk_lines(lines):
                text = "\n".join(part)
                if text in seen:
                    continue
                seen.add(text)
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


# ---------------------------------------------------------------- embeddings

def _embed_input(c: Chunk) -> str:
    return f"{c.title}\n{c.text}"


def _corpus_key(chunks: list[Chunk], model: str) -> str:
    h = hashlib.sha256(model.encode())
    for c in chunks:
        h.update(_embed_input(c).encode())
    return h.hexdigest()


def _normalize(m: np.ndarray) -> np.ndarray:
    return m / np.maximum(np.linalg.norm(m, axis=-1, keepdims=True), 1e-9)


def build_embeddings(force: bool = False) -> np.ndarray:
    """Load cached chunk vectors or compute them via the API (one-off, ~10 calls)."""
    from app.ai import llm

    chunks = _index().chunks
    key = _corpus_key(chunks, llm.EMBED_MODEL)
    if not force and EMBED_CACHE.exists():
        data = np.load(EMBED_CACHE)
        if str(data["key"]) == key:
            return data["vectors"].astype(np.float32)
    log.info("embedding %d chunks with %s", len(chunks), llm.EMBED_MODEL)
    vecs = _normalize(np.asarray(llm.embed([_embed_input(c) for c in chunks]), dtype=np.float32))
    np.savez_compressed(EMBED_CACHE, key=np.asarray(key), vectors=vecs.astype(np.float16))
    return vecs


_vectors_cache: np.ndarray | None = None


def _vectors() -> np.ndarray | None:
    global _vectors_cache
    if _vectors_cache is None:
        try:
            _vectors_cache = build_embeddings()
        except Exception as e:  # noqa: BLE001 — no key / API down -> BM25 only
            log.warning("embeddings unavailable, BM25 only: %s", e)
            return None
    return _vectors_cache


def _query_vector(query: str) -> np.ndarray | None:
    from app.ai import llm
    try:
        return _normalize(np.asarray(llm.embed([query])[0], dtype=np.float32))
    except Exception as e:  # noqa: BLE001
        log.warning("query embedding failed, BM25 only: %s", e)
        return None


# ---------------------------------------------------------------- search

def retrieve(query: str, k: int = 4, mode: str = "hybrid") -> list[dict]:
    """Top-k chunks: [{text, title, url, score, similarity}].

    mode: "hybrid" (default) | "bm25" (offline) | "vector".
    score: fused rank score (higher = better), comparable only within one query.
    similarity: cosine query↔chunk in 0..1, or None without embeddings.
    """
    idx = _index()
    bm25 = idx.search(query, CANDIDATES) if mode != "vector" else []

    sims = None
    if mode != "bm25" and (vecs := _vectors()) is not None and (q := _query_vector(query)) is not None:
        sims = vecs @ q

    if sims is None:  # BM25 only
        if mode == "vector":
            return []
        return [{"text": c.text, "title": c.title, "url": c.url, "score": round(s, 3), "similarity": None}
                for s, c in bm25[:k]]

    pos = {id(c): i for i, c in enumerate(idx.chunks)}
    fused: dict[int, float] = {}
    for rank, (_, c) in enumerate(bm25):
        fused[pos[id(c)]] = fused.get(pos[id(c)], 0) + 1 / (RRF_K + rank)
    for rank, i in enumerate(np.argsort(-sims)[:CANDIDATES]):
        fused[int(i)] = fused.get(int(i), 0) + 1 / (RRF_K + rank)

    top = sorted(fused.items(), key=lambda x: -x[1])[:k]
    return [{"text": idx.chunks[i].text, "title": idx.chunks[i].title, "url": idx.chunks[i].url,
             "score": round(s * 100, 3), "similarity": round(float(sims[i]), 3)} for i, s in top]


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    v = build_embeddings(force=True)
    print(f"cached {v.shape[0]} vectors ({v.shape[1]}-d) -> {EMBED_CACHE}")


def stats() -> dict:
    """Corpus size for /health."""
    chunks = _index().chunks
    return {"documents": len(list(KNOWLEDGE_DIR.glob("*.md"))), "chunks": len(chunks),
            "embeddings": EMBED_CACHE.exists()}

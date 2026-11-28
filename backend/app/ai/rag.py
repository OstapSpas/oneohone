"""Пошук по базі знань ``app/ai/knowledge/*.md``.

Два режими:

1. **Семантичний** — якщо є ``GEMINI_API_KEY``: чанки + ембединги + косинус.
   Ембединги кешуються в памʼяті на час роботи процесу.
2. **Лексичний** — працює завжди, без мережі: BM25-подібна оцінка за
   збігом токенів. Це фолбек, який робить RAG корисним навіть без ключа,
   і саме він використовується в тестах.

Документи мають YAML-подібний заголовок з ``title`` та ``url``.
"""
from __future__ import annotations

import logging
import math
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from app.ai import llm

log = logging.getLogger("rag")

KNOWLEDGE_DIR = Path(__file__).parent / "knowledge"

MIN_SCORE = 0.12
CHUNK_CHARS = 900
OVERLAP_CHARS = 120


@dataclass
class Chunk:
    doc: str
    title: str
    url: str | None
    text: str
    index: int


def _parse_front_matter(raw: str) -> tuple[dict[str, str], str]:
    """Витягує ``--- title/url ---`` і повертає (метадані, тіло)."""
    meta: dict[str, str] = {}
    if raw.startswith("---"):
        parts = raw.split("---", 2)
        if len(parts) >= 3:
            for line in parts[1].splitlines():
                if ":" in line:
                    key, value = line.split(":", 1)
                    meta[key.strip().lower()] = value.strip()
            return meta, parts[2].strip()
    return meta, raw.strip()


def _split(text: str) -> list[str]:
    """Ріже документ на чанки по абзацах, не розриваючи речення посередині."""
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    chunks: list[str] = []
    current = ""
    for paragraph in paragraphs:
        if len(current) + len(paragraph) + 2 <= CHUNK_CHARS:
            current = f"{current}\n\n{paragraph}".strip()
        else:
            if current:
                chunks.append(current)
            current = paragraph
    if current:
        chunks.append(current)

    # додаємо перекриття, щоб контекст на межі не губився
    if len(chunks) > 1 and OVERLAP_CHARS:
        merged: list[str] = []
        for i, chunk in enumerate(chunks):
            tail = chunks[i - 1][-OVERLAP_CHARS:] if i > 0 else ""
            merged.append(f"{tail}\n{chunk}".strip() if tail else chunk)
        return merged
    return chunks


@lru_cache(maxsize=1)
def chunks() -> list[Chunk]:
    """Усі чанки бази знань. Читається один раз за процес."""
    result: list[Chunk] = []
    if not KNOWLEDGE_DIR.exists():
        log.warning("RAG: каталог знань відсутній — %s", KNOWLEDGE_DIR)
        return result

    for path in sorted(KNOWLEDGE_DIR.glob("*.md")):
        try:
            raw = path.read_text(encoding="utf-8")
        except OSError as exc:
            log.warning("RAG: не читається %s (%s)", path.name, exc)
            continue
        meta, body = _parse_front_matter(raw)
        title = meta.get("title") or path.stem.replace("_", " ").title()
        url = meta.get("url") or None
        for index, piece in enumerate(_split(body)):
            result.append(
                Chunk(doc=path.name, title=title, url=url, text=piece, index=index)
            )

    log.info("RAG: завантажено %d чанків із %d документів", len(result), len({c.doc for c in result}))
    return result


_TOKEN_RE = re.compile(r"[\w\u0400-\u04FF]+", re.UNICODE)

# Слова, які є в будь-якому питанні й не несуть сенсу для пошуку.
_STOP = {
    "the", "a", "an", "is", "are", "to", "of", "and", "or", "in", "on", "at", "for",
    "i", "my", "me", "we", "you", "it", "do", "does", "can", "how", "what", "where",
    "when", "which", "why", "there", "here", "this", "that", "with", "from", "be",
    "я", "мені", "мене", "мій", "моя", "моє", "мої", "де", "як", "що", "чи", "є",
    "в", "у", "на", "до", "з", "із", "та", "і", "й", "а", "але", "це", "цей", "ця",
    "мені", "треба", "можна", "потрібно", "будь", "ласка", "скажіть", "підкажіть",
}


def _tokens(text: str) -> list[str]:
    lowered = text.lower()
    words = _TOKEN_RE.findall(lowered)
    return [w for w in words if len(w) > 2 and w not in _STOP]


def _lexical_scores(query: str, items: list[Chunk]) -> list[float]:
    """BM25-подібна оцінка, нормалізована на «повне покриття запиту».

    Наївна нормалізація на максимум давала химерні результати: рідкісне
    слово («найближча») у нерелевантному документі перебивало документ, де
    є і «найближча», і «аптека». Тому ділимо на суму IDF усіх термів
    запиту — тоді оцінка відображає, яку ЧАСТИНУ запиту покрито.
    """
    query_tokens = _tokens(query)
    if not query_tokens or not items:
        return [0.0] * len(items)

    doc_tokens = [_tokens(f"{c.title} {c.title} {c.text}") for c in items]
    doc_sets = [set(tokens) for tokens in doc_tokens]
    n_docs = len(items)
    avg_len = sum(len(t) for t in doc_tokens) / max(n_docs, 1)

    df: dict[str, int] = {}
    for token in set(query_tokens):
        df[token] = sum(1 for s in doc_sets if token in s)

    idf = {
        token: math.log(1 + (n_docs - df[token] + 0.5) / (df[token] + 0.5))
        for token in set(query_tokens)
    }
    total_idf = sum(idf.values())

    k1, b = 1.4, 0.75
    scores: list[float] = []
    for tokens, token_set in zip(doc_tokens, doc_sets):
        raw = 0.0
        length = len(tokens) or 1
        counts: dict[str, int] = {}
        for token in tokens:
            if token in idf:
                counts[token] = counts.get(token, 0) + 1
        for token in set(query_tokens):
            if token not in token_set:
                continue
            tf = counts.get(token, 0)
            raw += idf[token] * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * length / avg_len))
        scores.append(min(1.0, raw / total_idf) if total_idf else 0.0)
    return scores


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


@lru_cache(maxsize=64)
def _semantic_index() -> tuple[list[list[float]], list[Chunk]] | None:
    """Ембединги чанків. ``None``, якщо LLM недоступний."""
    items = chunks()
    if not items:
        return None
    vectors = llm.embed([f"{c.title}\n{c.text}" for c in items])
    if not vectors or len(vectors) != len(items):
        return None
    return vectors, items


def retrieve(query: str, k: int = 4) -> list[dict]:
    """Повертає ``[{text, title, url, score}]`` — найрелевантніші чанки."""
    items = chunks()
    if not items:
        return []

    # 1) семантика, якщо є ключ
    index = _semantic_index()
    if index is not None:
        vectors, indexed_items = index
        query_vector = llm.embed([query])
        if query_vector:
            scored = [
                (chunk, _cosine(query_vector[0], vector))
                for chunk, vector in zip(indexed_items, vectors)
            ]
            scored.sort(key=lambda pair: pair[1], reverse=True)
            top = [(c, s) for c, s in scored[:k] if s >= 0.35]
            if top:
                return [
                    {"text": c.text, "title": c.title, "url": c.url, "score": round(s, 3)}
                    for c, s in top
                ]

    # 2) лексичний фолбек (оцінки вже нормалізовані до 0..1)
    scores = _lexical_scores(query, items)
    if not any(scores):
        return []
    ranked = sorted(zip(items, scores), key=lambda pair: pair[1], reverse=True)[:k]
    return [
        {
            "text": chunk.text,
            "title": chunk.title,
            "url": chunk.url,
            "score": round(float(score), 3),
        }
        for chunk, score in ranked
        if score >= MIN_SCORE
    ]


def stats() -> dict:
    """Діагностика для /health."""
    items = chunks()
    return {
        "documents": len({c.doc for c in items}),
        "chunks": len(items),
        "mode": "semantic" if _semantic_index() is not None else "lexical",
    }


def snippet(text: str, query: str, max_chars: int = 400) -> str:
    """Вирізати з чанка найрелевантніший фрагмент, не обриваючи речень.

    Просте обрізання по довжині давало «...tinum Lounge** — для власників...»
    замість змістовного тексту. Тому спершу ділимо чанк на секції за
    markdown-заголовками, вибираємо найрелевантнішу й повертаємо її.
    """
    text = text.strip()
    if len(text) <= max_chars:
        return _clean(text)

    # ділимо на секції за markdown-заголовками (##, ###)
    sections = [s.strip() for s in re.split(r"\n(?=#{1,3}\s)", text) if s.strip()]
    if not sections:
        sections = [text]

    query_tokens = set(_tokens(query))

    def score(section: str) -> float:
        tokens = set(_tokens(section))
        return float(len(tokens & query_tokens))

    best = max(sections, key=score)
    if score(best) == 0:
        best = text

    if len(best) <= max_chars:
        return _clean(best)

    # все ще довго — добираємо речення, поки влазить
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", best) if s.strip()]
    chosen: list[str] = []
    used = 0
    for sentence in sentences:
        if used + len(sentence) + 1 > max_chars:
            break
        chosen.append(sentence)
        used += len(sentence) + 1
    return _clean(" ".join(chosen).strip()) + "…"


_MD_NOISE = re.compile(r"[*#`>]+")


def _clean(text: str) -> str:
    """Прибрати markdown-розмітку — чат показує звичайний текст."""
    return " ".join(_MD_NOISE.sub(" ", text).split())



# BUD Buddy – Airport Assistant

This repository contains the full-stack implementation of the **BUD Buddy** hackathon project.

- **Frontend**: React + Vite (PWA) – `frontend/`
- **Backend**: FastAPI – `backend/app/` (`routers/`, `models/`, `services/`)
- **AI module**: LLM agent, RAG, vision, EU261 rights, complaint – `backend/app/ai/`
- **Documentation**: `docs/`

## Structure

```
backend/
  requirements.txt
  .env.example
  app/
    main.py            # FastAPI app, includes routers under /api
    models/schemas.py  # shared API contract (pydantic)
    routers/           # HTTP endpoints (ai.py: /chat /locate /rights /complaint)
    services/          # backend logic: flight, places, route, hotels, ticket
    ai/
      llm.py           # single LLM interface (hackathon gateway, OpenAI-compatible)
      rag.py           # retrieve(query, k) over ai/knowledge/
      agent.py         # chat agent with function calling
      vision.py        # sign photo -> node_id
      rights.py        # EU261, deterministic
      complaint.py     # complaint letter
      knowledge/       # markdown docs with title + url
frontend/
  public/
  src/{assets,components,pages}/
docs/
```

## Run backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # set LLM_API_KEY and LLM_BASE_URL (hackathon gateway)
uvicorn app.main:app --reload
# http://localhost:8000/docs
```

## AI knowledge base (RAG)

`backend/app/ai/knowledge/` holds markdown docs built from official sources
(bud.hu, EU 261/2004, EU 1107/2006, Your Europe). Each doc has `title` + `url` frontmatter,
used as the answer's source. `bud_venues.json` is a structured list of all restaurants and
shops with location and weekly opening hours (usable for `/api/places`).

```bash
cd backend
python scripts/build_knowledge.py   # re-scrape sources (stdlib only)
pytest -q tests                     # retrieval checks for the demo questions
```

Search: `from app.ai.rag import retrieve; retrieve("baggage storage", k=4)`
→ `[{text, title, url, score, similarity}]`. Hybrid: BM25 (exact terms) + `bge-m3`
embeddings (meaning, any language), merged by reciprocal rank fusion. Chunk vectors are
cached in `knowledge/embeddings.npz`; after rebuilding the corpus run `python -m app.ai.rag`.
Without the API it falls back to BM25.

## LLM (`backend/app/ai/llm.py`)

| Model | Use |
|---|---|
| `glm-5.3-flash` | chat, function calling, JSON, **vision** (main) |
| `deepseek-v4.1-flash` | text fallback on 429 / timeout / 5xx (no vision) |
| `bge-m3` | embeddings (1024-d, multilingual) |

`chat()`, `generate()`, `generate_vision()`, `embed()`; on failure raises `LLMUnavailable`
(show `llm.FRIENDLY_ERROR`). GLM is a reasoning model: we send `reasoning_effort="low"`
and a generous `max_tokens`.

# Not indexed by RAG

Hand-written summaries from the backend branch. They are **not** used by the assistant because
their sources could not be verified: the bud.hu URLs they cite return 404, and some claims
contradict bud.hu (e.g. a landside pharmacy "07:00–21:00" — bud.hu lists no pharmacy).
Verify each fact against the live source, fix `url:`, then move the file to `../knowledge/`
and run `python -m app.ai.rag` to refresh embeddings.

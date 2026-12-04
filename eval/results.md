# Evaluation results

**Not run against the real services yet.** `make eval` needs `GEMINI_API_KEY` and
`TAVILY_API_KEY` (free tiers are enough: about 8 Tavily credits and ~10 Gemini requests per
topic). Once run, this file and `results.json` are overwritten with real numbers, and the LLM and
Tavily responses are cached in `eval/cache/` so anyone can reproduce them without keys.

What the harness measures (see `eval/run.py`):
- citation validity, claim support rate (independent LLM judge), plan coverage and distinct domains
  on the 15 topics in `eval/topics.yaml`;
- reviewer catch rate on the 10 drafts with planted errors in `eval/planted.yaml`;
- p50/p95 run time, tokens, estimated paid-tier cost and Langfuse units per run.

The harness itself is checked with mocks: `uv run python -m eval.run --mock --limit 3` runs the
full graph on three topics and writes `eval/results-mock.md` (git-ignored; those numbers come from
the offline stand-ins and mean nothing).

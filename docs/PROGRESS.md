# Progress (handoff log)

## Status
**Current milestone:** M7 – Tracing + evaluation (next)

| # | Milestone | Status |
|---|---|---|
| M0 | Repo foundation | done |
| M1 | Data + platform | done |
| M2 | Graph skeleton + durability | done (built together with M3–M4) |
| M3 | Planner + researchers | done |
| M4 | Writer + reviewer | done |
| M5 | Delivery | done |
| M6 | UI | done |
| M7 | Tracing + evaluation | pending |
| M8 | Demo + production profile + docs | pending |
| M9 | Final check | pending |

**Next:** M7 – Langfuse spans verified against a real project (needs keys), eval topics + planted drafts + `make eval`.

## Blockers / open questions
- Stitch's code export couldn't be copied from the in-app browser, so the UI was built from the
  seven screens as seen in the canvas (summary in docs/ui/README.md). Optional: export each screen
  (.zip) into docs/ui/ for reference.

## How to verify
```bash
docker compose up -d --wait db                 # Postgres on localhost:55462
make check                                     # ruff, mypy, eslint, prettier, tsc, pytest (49 tests)
make check DOCKER=1                            # same, with uv/Node in containers
```
Expected: all tests pass with mocked LLM and Tavily. `tests/test_durability.py` starts a real
worker process, SIGKILLs it mid-research and checks the run resumes without repeating finished
sub-questions. `tests/test_graph.py` walks the whole flow: plan checkpoint → edit + approve →
parallel researchers → writer → reviewer sends v1 back (planted unsupported claim + invalid
citation) → v2 clean → request changes → v3 → approve.

UI and end-to-end (mocked LLM + Tavily, no keys):
```bash
cp .env.example .env    # then set LLM_PROVIDER=mock and SEARCH_PROVIDER=mock to try it offline
docker compose up -d --build --wait
docker compose exec api python -m app.cli create-admin      # prompts for email + password
# http://localhost:3030 → New research → Create plan → Approve plan → watch the graph → Review report → Approve → Download PDF
make e2e                                       # Playwright: the same flow, plus a role check
```

## Session log
- 2026-12-02 – Claude Code (desktop) – Repo created from SPEC/CONVENTIONS/KICKOFF; library versions verified on PyPI and pinned; architecture.md written.

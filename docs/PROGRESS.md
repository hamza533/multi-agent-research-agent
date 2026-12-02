# Progress (handoff log)

## Status
**Current milestone:** M6 – UI (next)

| # | Milestone | Status |
|---|---|---|
| M0 | Repo foundation | done |
| M1 | Data + platform | done |
| M2 | Graph skeleton + durability | done (built together with M3–M4) |
| M3 | Planner + researchers | done |
| M4 | Writer + reviewer | done |
| M5 | Delivery | done |
| M6 | UI | pending |
| M7 | Tracing + evaluation | pending |
| M8 | Demo + production profile + docs | pending |
| M9 | Final check | pending |

**Next:** M6 UI from the Stitch designs, Playwright end-to-end test against mocks.

## Blockers / open questions
- Stitch designs: 2 of 7 screens captured so far (the browser pane was hidden, which stops Stitch
  rendering). Capture the rest before M6.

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

## Session log
- 2026-12-02 – Claude Code (desktop) – Repo created from SPEC/CONVENTIONS/KICKOFF; library versions verified on PyPI and pinned; architecture.md written.

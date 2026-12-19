# AGENTS.md

## Project
Scout Research: research reports in minutes, not days – every claim cited, fact-checked by a
reviewer agent, and approved by a human. Full requirements: docs/SPEC.md. Shared rules:
docs/CONVENTIONS.md.

## Start here
1. Read docs/PROGRESS.md (current status + next step).
2. Read docs/SPEC.md, docs/architecture.md and docs/DECISIONS.md before changing the stack or the graph.

## Commands
make setup | make dev | make test | make lint | make check | make eval | make seed

No uv or Node on the machine? Append `DOCKER=1` (e.g. `make check DOCKER=1`).
Other targets: `make e2e` (Playwright against mocks), `make create-admin`, `make migrate`, `make bicep`.

## Structure
```
app/
  main.py        FastAPI app, middleware (request IDs, security headers), health checks
  api/           routers: auth, runs (plans, checkpoints, events SSE), reports, library, admin
  graph/         LangGraph: state.py, nodes (planner, researcher, writer, reviewer), build.py, runner.py
  llm.py         the only module that talks to an LLM (Gemini via langchain-google-genai, or mock)
  search.py      Tavily search + extract (or mock), retries, source scoring
  citations.py   [N12] markers → links, invalid markers dropped, claims extracted
  untrusted.py   wrapping and sanitising web content before it reaches a prompt
  budget.py      per-run budgets (cost, tokens, LLM calls, sources, minutes)
  ratelimit.py   Postgres-backed global LLM rate limiter
  tracing.py     Langfuse (one trace per run; agent, tool and LLM spans)
  jobs.py / worker.py   Postgres job queue (SKIP LOCKED) + worker (embedded | separate)
  events.py      run events (SSE replay)    export.py  Markdown + WeasyPrint PDF   email.py  SMTP
  auth.py        users, Argon2, session cookies, CSRF, roles     demo.py  demo guards + retention purge
  mocks.py       deterministic LLM + Tavily fixtures for tests, CI, e2e and keyless demos
  seed.py / examples.py   `make seed`: demo user + example gallery (sample_data/examples/*.json)
migrations/      Alembic (0002 creates the LangGraph checkpoint tables)
tests/           pytest (unit + integration on real Postgres, mocked LLM/Tavily)
eval/            topics.yaml, planted.yaml (10 drafts with planted errors), run.py, cache/, results.{md,json}
ui/              Next.js App Router + TypeScript + shadcn/ui + Tailwind; e2e/ = Playwright
deploy/azure/    Bicep production profile (validated in CI, not deployed); render.yaml + docs/deploy.md = free demo
docs/            SPEC, CONVENTIONS, PROGRESS, DECISIONS, architecture, api, ui/
```

## Rules
- Follow docs/SPEC.md stack; adding a dependency requires a DECISIONS.md entry.
- `make check` must pass before committing; never commit secrets.
- Small conventional commits on a feat/ or fix/ branch.
- End every session by updating docs/PROGRESS.md (status, next step, session log line).
- Schema changes: edit `app/models.py`, then `uv run alembic revision --autogenerate -m "..."`, review the file. Never `create_all`.
- LLM calls only through `app/llm.py`; Tavily calls only through `app/search.py`. Both have timeouts and retries.
- Tests and CI never spend real credits: `LLM_PROVIDER=mock`, `SEARCH_PROVIDER=mock`. Only `make eval` calls real services.
- Logs: IDs and metadata only, never page text, report text, personal data or secrets.

## MCP servers
| Server | Why | Claude Code | Cursor / Codex / Antigravity |
|---|---|---|---|
| shadcn | install/browse UI components | in .mcp.json | `pnpm dlx shadcn@latest mcp init --client cursor` (or `codex`); Antigravity: add `npx shadcn@latest mcp` in its MCP settings |
| neon (deploy step only) | manage the demo DB | `claude mcp add --transport http neon https://mcp.neon.tech/mcp` then `/mcp` to log in | add URL `https://mcp.neon.tech/mcp` in the tool's MCP settings |

## Gotchas
- **The checkpointer is required, never in-memory in the app.** Runs pause for humans for hours and
  must survive restarts; the graph is always compiled with `PostgresSaver` (`app/graph/runner.py`).
  `MemorySaver` is only acceptable inside a unit test.
- **Graph changes can break resuming old checkpoints.** Renaming/removing a node or a state key
  makes paused runs unresumable. Bump `GRAPH_VERSION` in `app/graph/build.py`, add a line to the
  "Graph versions" table in docs/DECISIONS.md, and decide what happens to paused runs (the worker
  marks runs from another graph version as failed with a clear message instead of corrupting them).
- **Gemini free tier allows very few requests per minute.** All LLM calls pass the Postgres-backed
  limiter (`LLM_MAX_RPM`, shared by every worker) and back off on 429. `RESEARCH_CONCURRENCY`
  (default 2) caps parallel researchers; raising it does not make the free tier faster. Some
  free keys also have a **daily** cap of 20 requests per model (`gemini-3.6-flash`): the app then
  stops with a clear "daily quota" error instead of retrying. `make eval` used a Flash-Lite model.
- **Citation mapping:** the writer may only cite `[N<num>]` note markers. `app/citations.py` drops
  markers that don't match a note of the same run and marks the claim unsupported. Never trust the
  LLM's own numbering for the source list.
- **Web content is untrusted.** Page text only reaches prompts through `app/untrusted.py`
  (sanitised, truncated, wrapped as data). A note's quote must be found verbatim in the page or it
  is dropped. Don't add a code path that puts raw page text in a prompt.
- **Langfuse free tier is 50k units a month.** Every LLM call, tool call and agent span is a unit; a
  quick run is ~20 units (measured), a standard run ~35–50, `make eval` on 15 topics ~300. Tracing is off when the keys
  are unset (tests, CI).
- **`make eval` replays from `eval/cache/`.** Prompts must be identical across runs for that:
  researchers number sources locally, notes are numbered per sub-question (N301…), and the eval
  runs researchers in sub-question order (`EVAL_ORDERED_RESEARCH`) with a frozen recency date. A
  change to any prompt invalidates the cache for that step (a re-run with keys refills it).
- **`EVAL_AUTO_APPROVE` is demo-only.** Settings refuse it unless `DEMO_MODE=true`; it skips both
  human checkpoints and must never be on in a client deployment.
- **Render's free plan sleeps when idle, possibly mid-run.** The embedded worker dies with it; the
  `run_graph` job's lease expires (`JOB_LEASE_SECONDS`) and the next wake-up resumes the run from its
  last checkpoint. Researchers that already finished are not repeated. The UI shows "Waking up the
  demo server" while `/health` is unreachable.
- Session cookies are SameSite=Lax and first-party because the UI proxies `/api/*` to the API
  (Next.js rewrite). Calling the API origin directly from the browser will not send the cookie.
- Host ports 3000/5432/8000 are often taken; compose publishes UI 3030, API 8030, Postgres 55462.

## Public-facing docs

README.md and docs/case-study.md are read by recruiters and clients. Keep them to what the project does and what it has proven. Open items, known limits, pending evaluations and next steps go in docs/PROGRESS.md (section "Open items and known limits"), not in the README or the case study.

# Kickoff – instructions for the AI coding agent

**Paste this into Claude Code (or any AI coding tool) to start:**
> Read `docs/KICKOFF.md`, then `docs/SPEC.md` and `docs/CONVENTIONS.md`, and build this project milestone by milestone as described in KICKOFF.md.

---

## Your job
Build `multi-agent-research-agent` exactly as described in `docs/SPEC.md`, following `docs/CONVENTIONS.md`. The stack is decided. Don't add or swap dependencies without a `docs/DECISIONS.md` entry explaining why.

## How to work
1. **Plan first.** Before coding, create `docs/architecture.md` and `docs/PROGRESS.md` (using the milestones below) and commit both. The architecture doc covers:
   - The LangGraph state schema.
   - Every node with its inputs and outputs.
   - Interrupt points.
   - The event types streamed to the UI.
   - The data model.
2. **Check library versions first.** Confirm the current stable versions and APIs of `langgraph`, `langgraph-checkpoint-postgres`, the Gemini chat binding, `langfuse`, `tavily-python` and `weasyprint` from their official docs and PyPI, then pin them. Don't rely on memory: these libraries change often.
3. **One milestone at a time** on `feat/<milestone>` branches:
   - Small conventional commits.
   - `make check` passes before every commit.
   - Merge when the milestone's checks pass.
4. **After each milestone:** update `docs/PROGRESS.md` (status, next step, how to verify, session-log line) and `docs/DECISIONS.md`.
5. **Ask the user only when truly blocked,** for example for API keys. Otherwise pick the option that fits the spec and record it.
6. **Never commit secrets.**
7. **UI:** match the designs in `docs/ui/`. If there are no images yet, use clean shadcn/ui defaults and leave a TODO in `PROGRESS.md`.
8. **Tests never spend real credits.** Tests and CI use mocked Tavily and LLM responses, recorded as fixtures. Only `make eval` calls the real services.

## Milestones
| # | Milestone | Done when |
|---|---|---|
| M0 | **Repo foundation** | `AGENTS.md` (template + gotchas), `CLAUDE.md` (`@AGENTS.md`), `Makefile`, `pyproject.toml` + `uv.lock`, `.python-version`, `/ui` Next.js + shadcn scaffold with `.nvmrc`, `docker-compose.yml` (API, worker, UI, Postgres), `.env.example`, `.gitignore`, CI (lint, type-check, test), MIT `LICENSE`, `CHANGELOG.md`, `.mcp.json` with shadcn. `make setup && make check` is green. |
| M1 | **Data + platform** | Alembic migrations for the data model, auth with roles, job queue + worker (`WORKER_MODE`), run events table + SSE endpoint with replay, health checks, rate limiting, security headers, structured logs. |
| M2 | **Graph skeleton + durability** | LangGraph state, all nodes stubbed, PostgresSaver checkpointer, interrupt checkpoints 1 and 2 with resume API. A test kills the worker mid-run and resumes from the checkpoint. |
| M3 | **Planner + researchers** | Planner with structured output and cost estimate. Parallel researchers (fan-out with a concurrency limit), Tavily search and extract, source filtering, de-duplication and quality score, notes with quotes. Global LLM rate limiter. Untrusted-content wrapping. |
| M4 | **Writer + reviewer** | Writer from notes only, with citation mapping (invalid markers dropped). Reviewer with per-claim support, coverage and diversity checks, revision loops capped at `MAX_REVISION_LOOPS`. Budget enforcement and partial reports. |
| M5 | **Delivery** | Markdown + WeasyPrint PDF export, report versions, idempotent email delivery, report library with search. |
| M6 | **UI** | New research form, plan review and edit, live run view (graph + event timeline), report review (claim badges, reviewer notes, approve / request changes / reject with override reason), library, run detail with Langfuse trace link and cost, settings. Playwright end-to-end test against mocks. |
| M7 | **Tracing + evaluation** | Langfuse tracing on every run (agent, tool and LLM spans). `eval/topics.yaml` (15 topics) and 10 planted-error drafts. `make eval` produces `eval/results.md` and `.json`. |
| M8 | **Demo + production profile + docs** | Demo mode (daily cap, example-report gallery, email allow-list). Vercel + Render + Neon deploy guide. `deploy/azure/` Bicep (Container Apps API + worker, Postgres Flexible, Key Vault, managed identity, App Insights), validated in CI, with a deploy workflow disabled by default. README per the CONVENTIONS template, with results and a cost estimate. |
| M9 | **Final check** | Every acceptance criterion in `SPEC.md` section 9 and the CONVENTIONS section 8 checklist ticked in `PROGRESS.md`. A fresh clone passes `make setup && make check`. |

## What the user does (not the agent)
- Gets **Gemini**, **Tavily** and **Langfuse Cloud** (Hobby) keys.
- Sets up a **Gmail app password** (or other SMTP) for delivery tests.
- Creates the **Neon**, **Render** and **Vercel** projects at the deploy step.
- Records the demo video at the end.

When a step needs one of these, stop, list exactly what's needed and where it goes, and continue with unblocked work using mocks.

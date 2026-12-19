# Progress (handoff log)

## Status
**Current milestone:** M9 – Final check (done, except the steps that need the owner: see
"Next steps for the owner").

| # | Milestone | Status |
|---|---|---|
| M0 | Repo foundation | done |
| M1 | Data + platform | done |
| M2 | Graph skeleton + durability | done (built together with M3–M4) |
| M3 | Planner + researchers | done |
| M4 | Writer + reviewer | done |
| M5 | Delivery | done |
| M6 | UI | done |
| M7 | Tracing + evaluation | done – real eval run 2026-12-06, Langfuse Cloud trace verified |
| M8 | Demo + production profile + docs | done; live deploy needs the owner's accounts |
| M9 | Final check | done (checklists below) |

### Next steps for the owner
1. **Live demo:** Neon + Render + Vercel projects (docs/deploy.md), then link it in the README. Use a
   Flash-Lite model or a paid key (see "Free-tier notes" there).
2. Product film and showcase screenshots: done (`showcase/portfolio/`). Optional: re-render the film after the demo is live if the URL should appear in it.
3. Optional: make the GitHub repo public (CodeQL then runs); SMTP (Gmail app password) to test real
   email delivery; export the Stitch screens (.zip) into docs/ui/ for reference.

## Blockers / open questions
- None blocking. Gemini's free tier on the owner's key allows only 20 requests/day for
  `gemini-3.6-flash`, so the evaluation used `gemini-3.5-flash-lite` (documented in the README).
- Stitch's code export couldn't be copied from the in-app browser, so the UI was built from the
  seven screens as seen in the canvas (summary in docs/ui/README.md).

## How to verify
```bash
docker compose up -d --wait db                 # Postgres on localhost:55462
make check                                     # ruff, mypy, eslint, prettier, tsc, pytest (55 tests)
make eval                                      # replays eval/cache with no keys → identical eval/results.md
make check DOCKER=1                            # same, with uv/Node in containers
make e2e                                       # Playwright against the mocked stack
make bicep                                     # Azure profile build + lint (needs the Azure CLI)
```
Expected: all tests pass with mocked LLM and Tavily. `tests/test_durability.py` starts a real
worker process, SIGKILLs it mid-research and checks the run resumes without repeating finished
sub-questions. `tests/test_graph.py` walks the whole flow: plan checkpoint → edit + approve →
parallel researchers → writer → reviewer sends v1 back (planted unsupported claim + invalid
citation) → v2 clean → request changes → v3 → approve.

Try it offline (no keys):
```bash
cp .env.example .env    # set LLM_PROVIDER=mock and SEARCH_PROVIDER=mock
docker compose up -d --build --wait && make seed
docker compose exec api python -m app.cli create-admin      # prompts for email + password
# http://localhost:3030 → New research → Create plan → Approve plan → watch the graph → Review report → Approve → Download PDF
```

## SPEC section 9 – acceptance criteria
- [x] `docker compose up` + `make seed` (example reports, demo user); starting a run shows the plan for approval.
- [x] Editing and approving the plan starts parallel researchers; live events stream, and a reload replays them (Playwright).
- [x] Durability: killing the worker during research resumes from the checkpoint without repeating finished sub-questions (tested).
- [x] Per-claim support badges; an unsupported claim blocks approval unless overridden with a logged reason (tested).
- [x] "Request changes" produces a revised version, keeps the history and returns for approval (tested).
- [x] Approved report exports to Markdown and PDF with working citation links and a source list; email delivery is idempotent (tested).
- [x] Budgets enforced: cost, time and source limits end the run as "partial" with a clear label (tested).
- [x] Each run links to its Langfuse trace with agent, tool and LLM spans and tokens (verified on Langfuse Cloud: 7 agent, 6 tool and 7 generation observations with tokens for a quick run).
- [x] Roles enforced: an analyst can't approve the final report (tested, also via the UI proxy in Playwright).
- [x] `make eval` reproduces the README numbers with 100% citation validity (verified with no API keys).
- [x] Production readiness: job queue + checkpointer, retention purge (`RUN_RETENTION_DAYS`), injection-safe web content, Playwright e2e with mocks in CI, `deploy/azure/` Bicep validated in CI, README "Production deployment" with 50 and 500 reports/month.
- [x] UI matches docs/ui/ (built from the seven Stitch screens).
- [x] AGENTS.md "Gotchas" lists all eight required items.
- [~] CONVENTIONS section 8 – see below (live demo and video are owner steps).

## CONVENTIONS section 8 – done checklist
- [x] Every SPEC acceptance criterion passes.
- [x] Production readiness (section 10) met; `deploy/azure/` Bicep validates in CI.
- [x] Handoff check: AGENTS.md, CLAUDE.md (`@AGENTS.md`), Makefile, up-to-date PROGRESS.md; a fresh clone passes setup + check (verified 2026-12-04 in Docker).
- [x] `docker compose up` works on a clean machine.
- [x] Evaluation numbers in the README (from eval/results.md).
- [x] CI is green (GitHub Actions on the private repo).
- [x] Product film (64 s, narrated) and showcase screenshots in `showcase/portfolio/`.
- [~] Live demo deployed in demo mode – guide and `render.yaml` ready; needs the owner's Neon/Render/Vercel accounts.
- [x] Upwork case study drafted (docs/case-study.md) with the eval numbers.

## Session log
- 2026-12-02 – Claude Code (desktop) – Repo created from SPEC/CONVENTIONS/KICKOFF; library versions verified on PyPI and pinned; architecture.md written.
- 2026-12-02 – Claude Code (desktop) – M0–M5: platform, LangGraph graph with durability test (found and fixed: `max_concurrency` delayed checkpoint saves of finished researchers), delivery.
- 2026-12-02 – Claude Code (desktop) – M6: captured the 7 Stitch screens, built the UI, Playwright e2e green against mocks; fixed claim underline colours purged by Tailwind.
- 2026-12-04 – Claude Code (desktop) – M7–M9: Langfuse generation spans + tracing test, eval harness (15 topics, 10 planted drafts, cache), demo seed + example gallery, render.yaml, deploy guide, Azure Bicep (validated), README, CHANGELOG 0.1.0; private GitHub repo created and pushed.
- 2026-12-06 – Claude Code (desktop) – Real eval (Gemini Flash-Lite + Tavily): 15/15 approved, 100% citation validity, 80.6% claim support, 10/10 planted errors; Langfuse Cloud trace verified. Found and fixed: daily-quota 429s retried for minutes, dropped connections not retried, Alembic silencing app logs, and prompt order-dependence that broke cache replay (now verified identical with no keys). Laptop sleep paused two runs.
- 2026-12-09 – Claude Code (desktop) – Two real reports run through the UI (vector DB comparison on gemini-3.6-flash with a human change request and two reviewer loops; EU AI Act overview on Flash-Lite), exported as the example gallery, real screenshots in the README. Found and fixed: the plan page didn't update live when the planner took longer than the page load (e2e now uses a mock LLM delay to cover it).
- 2026-12-11 – Claude Code (desktop) – Showcase: a fresh real run captured as a time-lapse, eight 4K screenshots as a fictional user, and a 64 s narrated Remotion film (Gemini TTS, Mixkit SFX) in `showcase/`, reviewed by an independent subagent. Run bf338f4c (capture run) is left waiting for report approval.

## Open items and known limits

Moved out of the public README and case study on 2026-12-19, so those stay focused on what the project does and has proven. Keep this list current; it is for development, not for readers of the README.

### From README: Limitations & next steps

- The evaluation ran at quick depth on Flash-Lite (free-tier quota); a standard-depth run on the
  default model needs a paid key.
- Paywalled and login-only sources are out of scope; PDFs behind authentication too.
- DOCX and Google Docs export (Markdown and PDF cover it today).
- Scheduled / recurring research, team workspaces and sharing links.
- A KEDA rule to scale the worker to zero between runs.

### From docs/case-study.md: Limits and next steps

The evaluation ran at quick depth on Gemini Flash-Lite because of free-tier quotas; standard depth on the default model needs a paid key. No paywalled or login-only sources; no scheduled research or team workspaces yet.

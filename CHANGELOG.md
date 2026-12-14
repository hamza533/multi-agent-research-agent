# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). Images are tagged with the release version.

## [Unreleased]
### Added
- Showcase package (`showcase/portfolio/`): a 64-second narrated product film built from real runs, its
  thumbnail and eight 4K screenshots; sources for the capture script and the Remotion film.
- Example gallery from two real runs (vector databases comparison, EU AI Act overview) and README
  screenshots from real data (`ui/scripts/screenshots.mjs`).
- Evaluation results with real Gemini + Tavily: 15/15 reports approved, 100% citation validity,
  80.6% claim support (independent judge), 100% plan coverage, 10/10 planted errors caught; cache
  committed so `make eval` reproduces them without keys.
### Changed
- Prompts are independent of scheduling order (local source numbers, per-sub-question note numbers).
### Fixed
- The plan page now updates live when the plan arrives after the page has loaded.
- A daily LLM quota error stops the run with a clear message instead of retrying; dropped
  connections are retried.
- Alembic no longer disables the app's loggers when migrations run in-process.

## [0.1.0] - 2026-12-04
### Added
- Repo foundation: uv + pyproject, Makefile, Docker Compose (db, api, worker, ui), CI (lint,
  types, tests, Playwright, image build + Trivy scan, Bicep), CodeQL, Dependabot.
- Data model and platform: Alembic migrations (incl. LangGraph checkpoint tables), Argon2 sessions
  with CSRF and admin/analyst/reviewer roles, Postgres job queue + worker with leases and heartbeat,
  run events with SSE replay, health checks, security headers, JSON logs, demo-mode guards,
  retention purge.
- LangGraph research graph on PostgresSaver: planner, plan checkpoint, parallel researchers
  (Tavily search + extract, source rules, de-duplication, quality scoring, verbatim-quote notes),
  writer with citation mapping, reviewer with claim support, coverage and diversity routing,
  report checkpoint, budgets with partial reports, global Postgres rate limiter, untrusted-content
  handling. Durability test that kills the worker mid-research.
- Delivery: Markdown and WeasyPrint PDF export, report versions, idempotent email, library search.
- UI from the Google Stitch designs: new research, plan review, live run (agent graph + event
  stream), report review (claim badges, citation quotes, versions, approve / request changes /
  reject with override), export and email, library, run detail and cost, settings.
- Langfuse tracing (agent, tool and generation spans per run) and the evaluation harness
  (15 topics, 10 planted-error drafts, cached responses).
- Demo seed with example gallery, Render/Vercel/Neon deploy guide, Azure Bicep production profile
  and a deploy workflow that is off by default.

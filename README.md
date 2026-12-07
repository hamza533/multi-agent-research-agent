# Scout Research – multi-agent research & report agent

![Report review: claims underlined by support, citation hover card with the exact source quote](docs/images/04-report-review.jpg)

**Research reports in minutes, not days: every claim cited, fact-checked by a reviewer agent, and approved by a human.**

For consultants, analysts, strategy and marketing teams, and founders who spend days on desk
research. A planner agent breaks the topic into sub-questions, a person approves the plan,
researcher agents read the web in parallel and take notes with verbatim quotes, a writer drafts
only from those notes, a reviewer agent checks every claim against the quote it cites, and a
person approves the report before it is exported or emailed.

[Deploy guide](docs/deploy.md) · [Architecture](docs/architecture.md) · [Decisions](docs/DECISIONS.md) · [Azure production profile](deploy/azure/README.md) · [Case study](docs/case-study.md)

## What it does
- **Plan, then approve.** The planner proposes 3–6 sub-questions with search queries, an outline
  and a cost estimate. Nothing is searched until a person approves (or edits) the plan – the run
  waits durably, for hours if needed (LangGraph interrupt + Postgres checkpointer).
- **Parallel research.** One researcher per sub-question (`RESEARCH_CONCURRENCY` at a time):
  Tavily search and extract, source rules (allowed/blocked domains, recency), de-duplication by
  canonical URL, quality scoring (domain reputation, recency, relevance), and notes whose quotes
  must appear verbatim in the page.
- **Cited writing.** The writer uses notes only and cites them as `[N12]`. The server turns
  markers into numbered source links and removes any that don't match a note of the run.
- **Fact-checking reviewer.** Every claim is judged against its quoted notes (supported / partial
  / unsupported), plus sub-question coverage and source diversity. It sends work back to the
  writer or to research, up to `MAX_REVISION_LOOPS` times.
- **Human sign-off.** Claim badges, citation hover cards with the exact quote, reviewer notes and
  version history. Approve, request changes (back to the writer, all versions kept) or reject.
  Unsupported claims block approval unless overridden with a logged reason.
- **Delivery.** Markdown and PDF (WeasyPrint) with working citation links, idempotent email
  delivery, and a searchable library with an example gallery.
- **Live and traceable.** An agent graph and event timeline streamed over Server-Sent Events
  (reloading replays them), budgets that end a run as a labelled partial report, and one Langfuse
  trace per run with agent, tool and LLM spans, tokens and cost.

| Plan review (checkpoint 1) | Live run | Approved & export |
|---|---|---|
| ![Plan review](docs/images/02-plan-review.jpg) | ![Live run](docs/images/03-live-run.jpg) | ![Export](docs/images/05-approved-export.jpg) |

Screenshots use the offline demo mode (mocked LLM and search, `.example` sources).

## Results
`make eval` runs the full graph on 15 topics with real Gemini Flash and Tavily, and the reviewer on
10 drafts with planted errors. **The real run is pending API keys**; the harness, metrics and
caching are in place and checked with mocks, and this table is filled from
[`eval/results.md`](eval/results.md) once it runs.

| Metric | Target | Result |
|---|---|---|
| Citation validity | 100% | pending |
| Claim support rate (independent LLM judge) | – | pending |
| Plan coverage | – | pending |
| Distinct domains per report | ≥ 4 | pending |
| Reviewer catch rate (planted errors) | – | pending / 10 |
| Run time p50 / p95 | – | pending |
| Est. paid-tier cost per report | – | pending (planner estimate ≈ $0.36 standard) |
| Langfuse units per run | – | pending |

What is already measured in tests (mocked services, 53 pytest tests + Playwright):
- Killing the worker process mid-research and restarting it resumes the run from its checkpoint
  **without repeating finished sub-questions** (`tests/test_durability.py`).
- Invalid citations are removed and the claim flagged; the reviewer loop fixes them
  (`tests/test_graph.py`).
- Cost, source and time budgets end the run as a labelled partial report.
- Analysts can't approve reports; unsupported claims need a logged override.

## Architecture
```mermaid
flowchart LR
  UI[Next.js UI] -->|start run| API[FastAPI]
  API --> Q[Job queue] --> WK[Worker: LangGraph graph]
  WK <--> CP[(Postgres: checkpoints, runs, events, notes, reports)]
  subgraph G [LangGraph]
    PL[Planner] --> H1{{Human checkpoint 1: approve plan}}
    H1 --> FAN[Fan-out: one researcher per sub-question]
    FAN --> R1[Researcher] & R2[Researcher] & R3[Researcher]
    R1 & R2 & R3 --> WR[Writer: notes only]
    WR --> RV[Reviewer: claim check + coverage]
    RV -->|issues, loops ≤ 2| WR
    RV -->|gap| FAN
    RV -->|ok| H2{{Human checkpoint 2: approve report}}
    H2 -->|changes| WR
    H2 -->|approved| EX[Export MD/PDF + optional email]
  end
  R1 & R2 & R3 --> TV[Tavily search + extract]
  PL & R1 & WR & RV --> LLM[Gemini Flash via rate limiter]
  WK -.->|traces| LF[Langfuse]
  API -->|SSE events| UI
```
Details – state schema, nodes, interrupts, event types, data model – in
[docs/architecture.md](docs/architecture.md).

## Stack & why
| Component | Choice | Why |
|---|---|---|
| Orchestration | LangGraph 1.2 | Shared state, `Send` fan-out, conditional revision loops and durable interrupts out of the box. |
| Durable state | langgraph-checkpoint-postgres | Runs survive crashes and wait for approval indefinitely, in the Postgres the app already has. |
| LLM | Gemini Flash via langchain-google-genai, wrapped by `app/llm.py` | $0 development, structured output; swapping provider changes one file. |
| Rate limiting | Postgres sliding window | The free tier's per-minute limit is per key, so the limiter is shared by every worker. |
| Web research | Tavily search + extract | Clean page text and domain/recency filters without maintaining scrapers. |
| Tracing | Langfuse Cloud | One trace per run with agent, tool and LLM spans – the trace clients ask about. |
| API | FastAPI + Pydantic, SSE | Typed API; events stream from a table, so replay works across processes. |
| Jobs | Postgres queue (`SKIP LOCKED`) + worker | Minutes-long runs off the request path, no Redis; a dead worker's run resumes from its checkpoint. |
| PDF | WeasyPrint | HTML/CSS → PDF with internal citation links, no headless browser. |
| UI | Next.js + shadcn/ui + Tailwind | Client-ready plan review, live graph and report review (designs from Google Stitch). |
| Auth | Argon2, DB sessions, CSRF, roles | Production baseline: admin, analyst, reviewer. |

Every choice and the alternatives considered: [docs/DECISIONS.md](docs/DECISIONS.md).

## Quick start
```bash
cp .env.example .env    # add GEMINI_API_KEY + TAVILY_API_KEY, or set LLM_PROVIDER=mock and SEARCH_PROVIDER=mock
docker compose up -d --build --wait && make seed
docker compose exec api python -m app.cli create-admin
```
Open http://localhost:3030, sign in, start a run. Ports in use? `UI_PORT`, `API_PORT` and `DB_PORT`
override 3030, 8030 and 55462.

## Configuration
Every variable is in [`.env.example`](.env.example) with a comment and where to get each key:
Gemini (Google AI Studio), Tavily, Langfuse Cloud, optional SMTP and Sentry. Limits per run
(`MAX_RUN_COST_USD`, `MAX_RUN_MINUTES`, `MAX_RUN_SOURCES`, …), concurrency, revision loops,
retention (`RUN_RETENTION_DAYS`) and demo mode (`DEMO_MODE`, `DEMO_DAILY_RUNS`,
`DEMO_EMAIL_ALLOWLIST`) are all environment variables.

## Evaluation
```bash
make eval                         # 15 topics + 10 planted drafts → eval/results.md and results.json
make eval-reviewer                # reviewer catch rate only
uv run python -m eval.run --mock --limit 3   # harness check without keys
```
Both checkpoints are auto-approved (`EVAL_AUTO_APPROVE`, refused unless `DEMO_MODE=true`). Claim
support is measured by a separate LLM judge pass, not the in-graph reviewer. All LLM and Tavily
responses are cached in `eval/cache/`, so the committed numbers reproduce without keys.

## Costs
- **Development: $0.** Gemini Flash free tier, Tavily free tier (1,000 credits/month; a quick run
  uses ~8, a standard run ~15–30), Langfuse Cloud Hobby (50k units/month), local Docker, and the
  demo on Vercel Hobby + Render free + Neon free. Tests and CI use mocks and spend nothing.
- **Per report (paid tiers):** ≈ $0.36 for a standard report (≈ $0.24 Gemini Flash + ≈ $0.12
  Tavily), from the planner's estimate; `make eval` will replace this with measured numbers.
  Each run's actual estimate is on its detail page.

## Production deployment
The Azure profile in [`deploy/azure/`](deploy/azure/README.md) (Bicep, validated in CI, deploy
workflow disabled by default): Azure Container Apps (API + separate worker), PostgreSQL Flexible
Server (app data, job queue and LangGraph checkpoints), Key Vault with managed identity, Container
Registry and Application Insights; paid Gemini or Vertex AI; Langfuse Cloud paid tier or
self-hosted.

| | 50 reports / month | 500 reports / month |
|---|---:|---:|
| Estimated total | ≈ $183 | ≈ $393 |
| Per report | ≈ $3.66 | ≈ $0.79 |

Assumptions and line items: [deploy/azure/README.md](deploy/azure/README.md#monthly-cost-estimate).
**Scaling:** workers scale out on the queue (each run is claimed by one worker; a dead one is
resumed by another); the real limit is the LLM rate limit, enforced globally. **Security:**
managed identity and Key Vault references (no secrets in settings), TLS to Postgres, HTTPS-only
ingress, Argon2 + CSRF + roles, untrusted web content sanitised and wrapped before any prompt,
non-root pinned images scanned in CI.

## Limitations & next steps
- Real evaluation numbers are pending API keys (see Results).
- Paywalled and login-only sources are out of scope; PDFs behind authentication too.
- DOCX and Google Docs export (Markdown and PDF cover it today).
- Scheduled / recurring research, team workspaces and sharing links.
- A KEDA rule to scale the worker to zero between runs.

## License
[MIT](LICENSE)

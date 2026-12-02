# SPEC – Multi-Agent Research & Report Agent
**Repo:** `multi-agent-research-agent` · **Priority:** 7 · **Follows:** `docs/CONVENTIONS.md`

## 1. Goal
Give it a topic and it produces a cited research report:
- A **planner** agent breaks the topic into sub-questions and an outline, and **a human approves or edits the plan**.
- **Researcher** agents search and read sources in parallel and take notes with evidence.
- A **writer** agent drafts the report only from those notes.
- A **reviewer** agent fact-checks every claim against its sources and sends work back when needed.
- **A human approves the final report** before it's exported or sent.

Every step, tool call, token and cost is traced.

**One-line value statement:** "Research reports in minutes, not days: every claim cited, fact-checked by a reviewer agent, and approved by a human."

## 2. Who it's for and the problem
Consultants, analysts, marketing and strategy teams, and founders who spend days on desk research: competitor scans, market overviews, vendor comparisons, policy summaries. Typical AI "research" output is uncited and unverifiable. This project demonstrates the "agentic" and "multi-agent" skills many job posts ask for, with the controls clients need.

## 3. Scope
### In scope (MVP)
1. **New research:**
   - Topic, optional focus or audience, report type (overview, comparison, market scan), depth (quick / standard / deep, which sets the number of sub-questions and sources).
   - Optional source rules: allowed or blocked domains, recency limit (for example last 12 months), region or language.
2. **Planner agent:**
   - Produces 3–6 sub-questions, each with search intents, plus the report outline, an estimated number of sources, and an estimated token cost.
   - **Human checkpoint 1 (LangGraph interrupt):** approve, edit (sub-questions or outline), or cancel. The run is paused durably and can be resumed hours later.
3. **Researcher agents (parallel, one per sub-question):**
   - **Tools:** Tavily search, Tavily extract (page content), and a `note` tool.
   - **Source handling:** sources are filtered by the rules, de-duplicated by canonical URL, and scored for quality (domain reputation list, recency, relevance). Up to N sources per sub-question.
   - **Notes:** short evidence notes, each with the source ID, quote (up to 300 characters), page title, URL, published date when available, and a relevance score.
   - **Web content is untrusted.** It's wrapped as data; instructions inside pages are ignored.
4. **Writer agent:**
   - Writes the report from **notes only**: executive summary, sections from the outline, a "key uncertainties / conflicting evidence" section, and a numbered source list.
   - Every factual sentence carries citation markers that map to note IDs. The server turns them into links and drops any that don't match real notes.
5. **Reviewer agent:**
   - Checks every claim against the cited note text: supported, partially supported or unsupported.
   - Checks coverage of every approved sub-question, and source diversity (at least `MIN_DISTINCT_DOMAINS`).
   - If problems are found, it routes back with targeted feedback to the writer (fix claims) or a researcher (fill a gap), up to `MAX_REVISION_LOOPS` times (default 2).
   - The final reviewer report is attached to the draft.
6. **Human checkpoint 2:** the reviewer sees the draft with per-claim support badges and the reviewer's notes, then chooses approve, request changes (with a comment, which loops back to the writer), or reject.
7. **Delivery after approval:**
   - Export to Markdown and PDF.
   - Optionally email it as a PDF attachment via SMTP to approved recipients.
   - Approved reports are stored in a searchable report library.
8. **Live progress:**
   - The UI shows the agent graph and a timeline of events streamed over Server-Sent Events: node started or finished, tool call, source found, note added, review result.
   - Reloading the page resumes the stream from stored events.
9. **Budgets and limits per run:**
   - Maximum sources, LLM calls, tokens, estimated cost (`MAX_RUN_COST_USD`, using paid-tier prices) and wall-clock time.
   - Concurrency limit for parallel researchers (`RESEARCH_CONCURRENCY`, default 2).
   - A global LLM rate limiter, because the Gemini free tier allows very few requests per minute.
   - When a limit is hit, the run ends gracefully with a partial report clearly labelled as partial.
10. **Observability:**
    - Every run traced in **Langfuse**: one trace per run, with spans for each agent, tool and LLM call, plus tokens and cost. The run page links to its trace.
    - Tokens and cost also stored in Postgres for the UI.
11. **Users and roles:**
    - `admin`: everything.
    - `analyst`: start runs, edit plans.
    - `reviewer`: approve final reports.
    - In demo mode one user may hold all roles, but the two checkpoints are still separate steps.
12. **Evaluation:**
    - 15 research topics.
    - Measures: citation validity, claim support rate, plan coverage, source diversity, reviewer catch rate on deliberately planted errors, time and cost per run, Langfuse units per run.

### Out of scope
- Paywalled or login-only sources, PDFs behind authentication.
- Google Docs export (Markdown and PDF cover it). Note DOCX as a next step.
- Scheduled or recurring research.
- Multi-tenant teams and sharing links.
- Running a self-hosted Langfuse server in the demo.
- Fine-tuning.

## 4. Stack (decided)
| Component | Choice | Why |
|---|---|---|
| Agent orchestration | **LangGraph** (Python, latest stable 1.x; verify the version in M0) | Justified here: shared state between agents, parallel fan-out (`Send`), conditional revision loops, and **durable human-in-the-loop interrupts**. Building these by hand would be a large, error-prone framework of our own. |
| Durable state | **`langgraph-checkpoint-postgres`** (PostgresSaver) | Runs survive restarts and crashes and can wait for approval indefinitely. Uses the Postgres the app already has. |
| LLM | Gemini Flash (free tier) through LangGraph-compatible chat model bindings, wrapped by `app/llm.py` with a global rate limiter | $0 development. Structured output for plans, notes and reviews. Swapping provider is contained. |
| Web research | **Tavily** search + extract | Clean, LLM-ready text and page extraction without maintaining scrapers. The free tier covers development. |
| Tracing | **Langfuse Cloud, Hobby (free)** via its Python SDK / LangGraph callback | Full trace of every agent step, tool call and cost. That trace is the deliverable clients ask about. Free tier: 50k units a month. |
| Backend | FastAPI + Pydantic, SSE for progress | Typed API, streaming events to the UI. |
| Run execution | Postgres-backed job queue + worker (CONVENTIONS section 10); the worker runs the graph | Long runs (minutes) stay off the request path. A crashed worker's run resumes from the last checkpoint. |
| Database | PostgreSQL (Neon in the demo) | Runs, events, sources, notes, reports, users, jobs, plus the LangGraph checkpoint tables. One database. |
| PDF export | **WeasyPrint** (HTML/CSS → PDF) | Pure-Python, good typography, no headless browser to run. |
| Email | SMTP | Optional delivery, free. |
| UI | Next.js + TypeScript + shadcn/ui + Tailwind | Same front-end stack as the other repos. It replaces the earlier Streamlit idea, so the plan review, live graph and report review look client-ready. |
| Auth, migrations, tests | Per CONVENTIONS section 10 (Argon2 sessions + roles, Alembic, pytest + Playwright) | Production baseline. |
| Live demo | Vercel (UI) + Render (API + embedded worker) + Neon (Postgres) + Langfuse Cloud Hobby | All free. If the Render server sleeps during a run, the run resumes from its checkpoint when the server wakes, which itself demonstrates durability. |
| Production profile | Azure Container Apps (API + separate worker) + Azure Database for PostgreSQL Flexible Server + Key Vault + managed identity + Application Insights; Langfuse Cloud paid tier or self-hosted Langfuse; paid Gemini or Vertex AI. Bicep in `deploy/azure/` | What a client would run. Validated in CI, not deployed. |
| Development MCP servers | `shadcn` in `.mcp.json`; `neon` only at the deploy step | Per CONVENTIONS section 3a. |

**Not used, on purpose:**
- CrewAI or AutoGen: LangGraph already covers the orchestration, with better durability and control.
- OpenAI Agents SDK: we use the Gemini free tier.
- A vector database: notes are per-run and small, so no embedding store is needed.
- Headless browser scraping.
- Redis, Celery.
- Streamlit.

## 5. Architecture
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

## 6. Data model
- **Run:** id, topic, options (JSON), status (`planning | awaiting_plan_approval | researching | writing | reviewing | awaiting_report_approval | approved | rejected | failed | partial`), budgets, tokens, est_cost_usd, langfuse_trace_id, created_by, timestamps.
- **RunEvent:** run_id, seq, type, payload, ts. Used for SSE replay.
- **Plan:** run_id, version, sub_questions (JSON), outline, approved_by, approved_at.
- **Source:** id, run_id, canonical_url, title, domain, published_at, quality_score.
- **Note:** id, run_id, sub_question_id, source_id, quote, summary, relevance.
- **Report:** run_id, version, markdown, citations (claim → note IDs), review (per-claim support, coverage, issues), approved_by, approved_at, pdf_path.
- **Delivery:** report_id, channel (`email`), recipients, status, idempotency_key.
- **User, Job:** per CONVENTIONS section 10.
- **LangGraph checkpoint tables:** managed by PostgresSaver.

## 7. Key rules
- **Citations come from data:** a citation marker must resolve to a note ID from the same run, otherwise it's removed and the claim is flagged as unsupported.
- **Claim support:** the reviewer judges each claim against the quoted note text, not the whole page. "Unsupported" claims block approval unless the human explicitly overrides with a reason, which is logged.
- **Graceful degradation:**
  - A failed search or extract is retried with backoff, and the source is then skipped.
  - A sub-question with no usable sources is reported as a gap in the report.
- **Demo mode:**
  - At most 3 runs a day (`DEMO_DAILY_RUNS`).
  - Depth limited to quick or standard.
  - Email delivery only to an allow-listed address.
  - A gallery of pre-generated example reports is always available, even if the free tiers are exhausted.

## 8. Evaluation
- **Topics:** 15 in `eval/topics.yaml`, mixed across overview, comparison and market scan, for example "EU AI Act obligations for small SaaS companies" or "Comparison of open-source vector databases".
- **Metrics:**
  - **Citation validity:** must be 100%.
  - **Claim support rate:** share of claims judged supported by an independent LLM-judge pass that's separate from the in-graph reviewer.
  - **Plan coverage:** share of approved sub-questions answered.
  - **Source diversity:** distinct domains per report.
  - **Reviewer catch rate:** 10 drafts with deliberately planted wrong facts or fake citations; how many the reviewer flags.
  - p50/p95 run time, tokens and estimated paid-tier cost per run, Langfuse units per run.
- **Free-tier handling:** the eval mode auto-approves both checkpoints (`EVAL_AUTO_APPROVE=true`, only allowed with `DEMO_MODE=true`), and throttles and caches LLM and Tavily calls.
- **Output:** `eval/results.md` and `eval/results.json`, committed.

## 9. Acceptance criteria
- [ ] `docker compose up` + `make seed` (example reports, demo user). Starting a run in the UI shows the planner's plan for approval.
- [ ] Editing the plan and approving it starts parallel researchers. Live events stream in the UI, and a page reload replays them.
- [ ] **Durability:** killing the worker during research and restarting it resumes the run from the last checkpoint without repeating finished sub-questions. Tested.
- [ ] The draft shows per-claim support badges. A planted unsupported claim blocks approval unless overridden with a logged reason.
- [ ] "Request changes" with a comment produces a revised version, keeps the version history, and goes back for approval.
- [ ] An approved report exports to Markdown and PDF with working citation links and a source list. Email delivery is idempotent.
- [ ] Budgets are enforced: hitting the cost, time or source limit ends the run as "partial" with a clear label.
- [ ] Each run links to its Langfuse trace, which shows agent, tool and LLM spans with tokens.
- [ ] Roles are enforced: an analyst can't approve the final report.
- [ ] `make eval` reproduces the README numbers, with 100% citation validity.
- [ ] Production readiness (CONVENTIONS section 10) is met, including:
  - The job queue and checkpointer.
  - Retention purge for runs, notes and events (`RUN_RETENTION_DAYS`).
  - Injection-safe handling of web content.
  - A Playwright end-to-end test (start → approve plan → watch progress → approve report → download PDF, using mocked Tavily and LLM in CI).
  - `deploy/azure/` Bicep validates in CI.
  - README "Production deployment" section with a monthly cost estimate at 50 and 500 reports a month.
- [ ] UI matches `docs/ui/`.
- [ ] `AGENTS.md` "Gotchas" lists:
  - The checkpointer is required, never in-memory in the app.
  - Graph changes can break resuming old checkpoints, so version the graph and keep a migration note.
  - The Gemini free-tier rate limiter and concurrency.
  - Citation mapping.
  - Web content is untrusted.
  - Langfuse free-tier units.
  - `EVAL_AUTO_APPROVE` is demo-only.
  - Render sleeping mid-run and resuming.
- [ ] Everything in CONVENTIONS section 8 is done, including the AI-tool handoff check in section 3a.

## 10. Environment variables
`GEMINI_API_KEY`, `LLM_MODEL`, `LLM_MAX_RPM`, `TAVILY_API_KEY`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST`, `DATABASE_URL`, `RESEARCH_CONCURRENCY=2`, `MAX_SOURCES_PER_QUESTION=6`, `MAX_REVISION_LOOPS=2`, `MIN_DISTINCT_DOMAINS=4`, `MAX_RUN_COST_USD`, `MAX_RUN_MINUTES=20`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, `DEMO_MODE`, `DEMO_DAILY_RUNS=3`, `DEMO_EMAIL_ALLOWLIST`, `EVAL_AUTO_APPROVE=false`, `RUN_RETENTION_DAYS=90`, `SESSION_SECRET`, `WORKER_MODE=embedded|separate`, `ALLOWED_ORIGINS`, `NEXT_PUBLIC_API_URL`, `SENTRY_DSN` (optional).

## 11. Expected development cost
**$0.**
- Gemini Flash: free tier.
- Tavily: free tier (1,000 credits a month). A standard run uses roughly 15–30 credits, so plan evaluation runs accordingly.
- Langfuse Cloud Hobby: 50k units a month.
- Local Docker during development.
- Demo on the Vercel Hobby, Render free and Neon free plans.

## 12. Upwork case study inputs
- **Problem:** slow manual desk research, and uncited AI output.
- **Solution:** planner, parallel researchers, writer and reviewer agents with two human checkpoints and full tracing.
- **Result:** "Cited reports in ~N minutes; 100% valid citations; X% of claims supported on 15 topics; reviewer caught Y/10 planted errors; ~$Z per report in production."

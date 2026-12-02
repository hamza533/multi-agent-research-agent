# Architecture

Scout Research turns a topic into a cited, fact-checked report. A LangGraph graph runs inside a
worker process; the API only writes rows, enqueues jobs and streams stored events.

```mermaid
flowchart LR
  UI[Next.js UI] -->|/api/* proxy| API[FastAPI]
  API -->|enqueue run_graph job| Q[(jobs table)]
  Q --> WK[Worker: LangGraph graph]
  WK <--> CP[(Postgres: checkpoints, runs, events, sources, notes, reports)]
  subgraph G [LangGraph graph v1]
    PL[planner] --> H1{{plan_review: interrupt 1}}
    H1 -->|approve| FAN((dispatch))
    H1 -->|cancel| END1([cancelled])
    FAN -->|Send per sub-question, max_concurrency = RESEARCH_CONCURRENCY| R[researcher × N]
    R --> WR[writer: notes only]
    WR --> RV[reviewer: claims, coverage, diversity]
    RV -->|claim issues, loops < MAX_REVISION_LOOPS| WR
    RV -->|research gap, loops < MAX| FAN
    RV -->|ok or loops used up| H2{{report_review: interrupt 2}}
    H2 -->|request changes| WR
    H2 -->|approve| FIN[finalize]
    H2 -->|reject| END2([rejected])
    R & WR & RV -.->|budget hit| PART[partial_report]
  end
  R --> TV[Tavily search + extract]
  PL & R & WR & RV --> LLM[app/llm.py → Gemini Flash, global rate limiter]
  WK -.->|one trace per run| LF[Langfuse Cloud]
  API -->|SSE /runs/:id/events| UI
  API -->|deliver_email job| SMTP[SMTP]
```

## Processes
| Process | What it does |
|---|---|
| `api` (FastAPI) | Auth, runs, plans, reports, library, exports, SSE. Never runs the graph. |
| `worker` (`python -m app.worker`) | Claims jobs (`SELECT … FOR UPDATE SKIP LOCKED`) and runs `run_graph` and `deliver_email`. `WORKER_MODE=embedded` runs the same loop in a thread inside the API (Render free plan). |
| `db` (Postgres 16) | App tables (Alembic) + LangGraph checkpoint tables (`PostgresSaver.setup()`, run by `alembic upgrade head` through a migration). |
| `ui` (Next.js) | Proxies `/api/*` to the API so session cookies are first-party. |

## LangGraph state (`app/graph/state.py`)
Large data (notes, sources, report text) lives in app tables; the graph state only carries IDs and
small decisions, so checkpoints stay small and the UI can read everything without the checkpointer.

| Key | Type | Reducer | Meaning |
|---|---|---|---|
| `run_id` | `str` | replace | Run UUID; also the checkpointer `thread_id`. |
| `plan_version` | `int` | replace | Approved plan version (rows in `plans`). |
| `research` | `dict[sq_id, ResearchResult]` | dict merge | Per sub-question: `status` (`done`/`gap`), `notes`, `sources`, `round`. |
| `research_round` | `int` | replace | 0 for the first fan-out, +1 for each gap-filling round. |
| `targets` | `list[str]` | replace | Sub-question IDs the next fan-out should (re)research. |
| `report_version` | `int` | replace | Latest report version written. |
| `revision_loops` | `int` | replace | Reviewer-driven loops used (≤ `MAX_REVISION_LOOPS`). |
| `feedback` | `Feedback \| None` | replace | What the writer must fix: claim IDs + notes from the reviewer, or the human's comment. |
| `review_ok` | `bool` | replace | Reviewer verdict for the latest version. |
| `partial_reason` | `str \| None` | replace | Set when a budget ends the run early. |
| `outcome` | `str \| None` | replace | `approved`, `rejected`, `cancelled`, `partial`. |

## Nodes
| Node | Reads | Writes (DB) | Returns (state) | Events |
|---|---|---|---|---|
| `planner` | run topic + options | `plans` v1, LLM usage | `plan_version` | `node.started/finished`, `plan.ready` |
| `plan_review` **interrupt 1** | latest plan | plan approval, edits as new version | `plan_version`, or `outcome=cancelled` | `checkpoint.waiting`, `checkpoint.resolved` |
| `dispatch` (conditional edge) | `targets` | – | `Send("researcher", {sq, round})` per target | – |
| `researcher` | sub-question, source rules | `sources`, `notes`, usage | `research[sq_id]` | `tool.call` (search/extract), `source.added`, `note.added`, `research.gap` |
| `writer` | notes (all rounds), outline, `feedback` | `reports` vN (markdown, citations) | `report_version` | `report.draft`, `citations.dropped` |
| `reviewer` | report vN claims + cited note quotes | `reports.review` | `review_ok`, `feedback`, `targets`, `revision_loops` | `review.result` |
| `report_review` **interrupt 2** | latest report + review | decision, override reason (`audit_events`) | `feedback` or `outcome` | `checkpoint.waiting`, `checkpoint.resolved` |
| `finalize` | approved report | run status `approved` | `outcome=approved` | `run.status` |
| `partial_report` | notes so far | report labelled partial (no LLM call) | `outcome=partial` | `run.partial` |

Routing after `reviewer`: issues with claims and loops left → `writer`; uncovered sub-questions
that have no usable sources (or too few distinct domains) and loops left → `dispatch` with those
targets; otherwise → `report_review`. Budget checks run before every LLM or Tavily call; a
`BudgetExceeded` inside any node sets `partial_reason` and routes to `partial_report`.

## Interrupts and resume
- Both checkpoints use `langgraph.types.interrupt()`; the run is paused in the Postgres checkpointer
  and the job finishes. Nothing holds a process or a connection while a run waits for a human.
- The API validates the decision (roles, override reason), stores edits/comments in app tables,
  and enqueues a `run_graph` job with `resume` = the decision. The worker calls
  `graph.invoke(Command(resume=decision), config)`.
- Crash recovery: a `run_graph` job whose worker dies keeps its lease until `JOB_LEASE_SECONDS`
  pass; another worker then reclaims it and calls `graph.invoke(None, config)`. Parallel researcher
  tasks that finished before the crash have their writes saved (`durability="sync"`), so only the
  unfinished sub-questions run again. A researcher that reruns first deletes its own half-written
  sources and notes.
- `GRAPH_VERSION` is stored on every run. The worker refuses to resume a run checkpointed by a
  different graph version (see AGENTS.md "Gotchas" and `docs/DECISIONS.md`).

## Events streamed to the UI (`run_events`)
`seq` is allocated per run with `UPDATE runs SET event_seq = event_seq + 1 … RETURNING`, so events
from parallel researchers never collide. `GET /runs/{id}/events` streams Server-Sent Events from the
table (`id: seq`); reconnecting with `Last-Event-ID` (or `?after=`) replays what was missed.

| Type | Payload (IDs and short text only) |
|---|---|
| `run.status` | `status`, `partial_reason?` |
| `node.started` / `node.finished` | `node`, `sub_question_id?`, `ms?` |
| `plan.ready` | `version`, `sub_questions`, `estimate` |
| `checkpoint.waiting` / `checkpoint.resolved` | `checkpoint` (`plan` / `report`), `decision?` |
| `tool.call` | `tool` (`search`/`extract`), `sub_question_id`, `query?`, `results`, `ms` |
| `source.added` | `source_id`, `domain`, `title`, `quality` |
| `note.added` | `note_num`, `sub_question_id`, `source_id` |
| `research.gap` | `sub_question_id`, `reason` |
| `report.draft` | `version`, `claims`, `dropped_citations` |
| `review.result` | `version`, `supported`, `partial`, `unsupported`, `coverage`, `domains`, `route` |
| `usage` | `agent`, `tokens`, `cost_usd` (running totals) |
| `run.partial` / `error` | `reason` |

## Data model (Alembic, `app/models.py`)
```mermaid
erDiagram
  users ||--o{ runs : creates
  runs ||--o{ run_events : has
  runs ||--o{ plans : has
  runs ||--o{ sources : has
  runs ||--o{ notes : has
  sources ||--o{ notes : quoted_in
  runs ||--o{ reports : has
  reports ||--o{ deliveries : sent_as
  runs ||--o{ llm_usage : costs
  runs ||--o{ audit_events : logs
```
- **users** (id, email, password_hash, roles `text[]` ⊂ {admin, analyst, reviewer}), **sessions**,
  **login_attempts**.
- **runs**: id, topic, options (JSON: focus, report_type, depth, source rules), status
  (`planning | awaiting_plan_approval | researching | writing | reviewing |
  awaiting_report_approval | approved | rejected | cancelled | failed | partial`), budgets (JSON),
  tokens_in/out, llm_calls, search_calls, extract_calls, est_cost_usd, langfuse_trace_id,
  graph_version, event_seq, active_seconds, partial_reason, error, created_by, timestamps.
- **run_events**: run_id, seq (unique per run), type, payload, ts.
- **plans**: run_id, version, sub_questions (JSON `[{id, question, intents[]}]`), outline (JSON),
  estimate (JSON), created_by, approved_by, approved_at.
- **sources**: id, run_id, sub_question_id, canonical_url (unique per run), url, title, domain,
  published_at, quality_score, round.
- **notes**: id, run_id, num (unique per run, used in citation markers), sub_question_id,
  source_id, quote (≤ 300 chars, verbatim from the page), summary, relevance, round.
- **reports**: run_id, version, markdown, claims (JSON: id, text, section, note nums, support),
  citations (claim → note IDs), review (JSON), is_partial, partial_reason, status
  (`draft | approved | rejected | superseded`), human_comment, override_reason, approved_by,
  approved_at.
- **deliveries**: report_id, channel `email`, recipients, status, idempotency_key (unique), error.
- **llm_usage**: run_id, agent, model, tokens_in, tokens_out, cost_usd, latency_ms (per call;
  feeds the per-agent table and the demo daily cap).
- **audit_events**: run_id, actor, action (`override_unsupported`, `reject`, …), detail.
- **jobs**: per CONVENTIONS section 10 (`run_graph`, `deliver_email`).
- **LangGraph checkpoint tables** (`checkpoints`, `checkpoint_blobs`, `checkpoint_writes`,
  `checkpoint_migrations`): owned by `PostgresSaver`, created by migration `0002`.

## Key rules in code
- **Citations come from data** (`app/citations.py`): the writer emits `[N12]` markers. Markers that
  don't match a note of the same run are removed; a claim left with no valid marker is marked
  unsupported. Valid markers become numbered links `[3](#source-3)` into the source list.
- **Untrusted web content** (`app/untrusted.py`): page text is truncated, stripped of control
  characters and wrapped in `<untrusted_source id=…>` delimiters; prompts say instructions inside
  are data. A note's quote must appear verbatim in the extracted text or it is dropped.
- **Budgets** (`app/budget.py`): sources, LLM calls, tokens, estimated cost, active minutes.
- **Rate limit** (`app/ratelimit.py`): a Postgres-backed sliding window (`LLM_MAX_RPM`) shared by all
  worker processes, plus backoff on 429.

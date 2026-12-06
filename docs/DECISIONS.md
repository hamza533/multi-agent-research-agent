# Decisions

Short entries: "chose X over Y because Z". Newest last within each section.

## Stack
- **LangGraph over hand-written orchestration (or CrewAI/AutoGen)**: shared state, `Send` fan-out with a concurrency limit, conditional revision loops and durable `interrupt()` checkpoints out of the box; building those by hand is a framework of our own. (SPEC 4)
- **`langgraph-checkpoint-postgres` over an in-memory or SQLite checkpointer**: runs wait hours for a human and must survive restarts and crashes, in the Postgres we already run.
- **Checkpoint tables created by an Alembic migration (0002 runs `PostgresSaver.setup()`) over calling `setup()` at startup**: CONVENTIONS forbids creating tables at runtime; a migration also upgrades them when the package is bumped.
- **Graph state holds IDs, the app tables hold the data** (notes, sources, reports): checkpoints stay small, the UI and library read normal tables, and retention purge is plain SQL.
- **Gemini through `langchain-google-genai` (`ChatGoogleGenerativeAI.with_structured_output`) over the raw REST API**: the SPEC asks for LangGraph-compatible bindings, and the Langfuse LangChain callback then traces every generation with tokens. Still wrapped by `app/llm.py`, so a provider swap changes one file.
- **Default model `gemini-3.6-flash`**: Gemini 2.5 Flash is retired for new keys (seen on the sibling invoice project, 2026-11); 3.6 Flash is the current Flash model with structured output. Set in `.env` (`LLM_MODEL`).
- **Postgres-backed global LLM rate limiter (`rate_slots`) over an in-process token bucket**: the free tier's per-minute limit is per key, so it must hold across the API's embedded worker and any separate workers.
- **Tavily `search` + `extract` through `tavily-python`**: clean text, domain include/exclude and time filters, no scrapers to maintain. Called only from `app/search.py` with timeouts and retries.
- **Researcher as a fixed tool loop (search → extract → note) over free-form LLM tool calling**: predictable cost and call count under a ~10 RPM free tier, and every tool call is still a traced span. The LLM decides what to note (the `note` tool's arguments, as structured output); code decides what to search and fetch.
- **A note's quote must appear verbatim in the extracted page**: cheap, strong guard against invented evidence, and the reviewer judges claims against these quotes only.
- **SSE via a plain `StreamingResponse` polling `run_events` over `sse-starlette`**: under 50 lines, works across processes (events come from the worker) and replays from the table on reconnect.
- **Event `seq` from a row-locked counter on `runs` over `max(seq)+1`**: parallel researchers emit at the same time; the counter can't produce duplicates.
- **Email address check with a small regex over `email-validator`**: recipients are admin-provided or allow-listed; SMTP rejects anything malformed. One less dependency.
- **PDFs rendered on demand (WeasyPrint) over storing them**: keeps the API stateless with no object storage to run; a PDF renders in well under a second. `reports.pdf_path` stays in the schema (SPEC 6) for a production profile that wants to cache PDFs in Blob Storage.
- **`markdown-it-py` for Markdown → HTML (PDF and email)**: CommonMark, HTML input disabled, so report text can't inject markup into the PDF.
- **PyYAML** for `eval/topics.yaml`: the SPEC names a YAML file.
- **Roles as a Postgres `text[]` on users over a single role column**: SPEC lets the demo user hold every role; admin implies all roles.
- **`cancelled` added to the run statuses**: SPEC lets the human cancel at checkpoint 1; none of the listed statuses fits.
- **Researcher concurrency gated by a semaphore in the node, not LangGraph's `max_concurrency`**: `max_concurrency` limits the same executor that saves finished tasks' checkpoint writes, so with every slot busy a finished researcher's result stayed unsaved and was redone after a crash (found by the kill test). The semaphore keeps `RESEARCH_CONCURRENCY` while saves happen at once.
- **Checkpoint durability `sync`**: each step and each finished task is persisted before the graph moves on; the extra write latency is negligible next to LLM calls.
- **API marks the report approved/rejected at decision time; the graph then closes the run**: exports and the library work the moment a reviewer approves, even if the worker is asleep (Render free).
- **Partial reports are built without an LLM call** (notes grouped by sub-question): the cost or call budget may be the limit that was hit.
- **Reviewer routing**: unsupported claims → writer (with the failing claims and reasons); otherwise an uncovered sub-question with no evidence, or fewer than `MIN_DISTINCT_DOMAINS` domains → another research round for those sub-questions excluding domains already used; otherwise → human. Each route uses one of `MAX_REVISION_LOOPS`.
- **Mocks plant two problems in every first draft** (a claim its note doesn't support and a citation to a note that doesn't exist): every test and e2e run exercises citation dropping, the reviewer and the revision loop. Mock sources use reserved `.example` domains so they can't pass for real research.
- **M2–M4 built on one branch**: the milestone plan asked for stub nodes in M2, but stubs would have been thrown away a few hours later; the graph, durability test and real agents landed together with tests for each milestone's "done when".
- **Evaluation on `gemini-3.5-flash-lite`, priced at `gemini-3.6-flash` rates**: the owner's free key allows 20 requests a day for 3.6 Flash and the eval needs ~150; the owner chose Flash-Lite over enabling billing or spreading the eval over a week. Costs stay priced at the default model so they show what production would cost.
- **Explicit Langfuse generation spans over the LangChain callback**: the same span for mock and real calls, with tokens and the paid-tier cost from our own accounting (what the UI shows). Checked on Langfuse Cloud: a quick run is ~20 observations.
- **Order-independent prompts** (sources numbered 1..n inside each researcher prompt, notes numbered per sub-question and round – N301 –, gap rounds exclude only earlier rounds' domains) plus, in the eval only, researchers run in sub-question order and recency uses a frozen date: the eval cache then replays every topic exactly with no keys (verified field by field).
- **A daily-quota 429 stops at once** (`QuotaExhausted`, dead-lettered) instead of retrying for minutes; dropped connections are retried like 5xx.

## Graph versions
| Version | Change | Paused runs from the previous version |
|---|---|---|
| 1 | Initial graph: planner → plan_review → researchers → writer ⇄ reviewer → report_review → finalize / partial_report | – |

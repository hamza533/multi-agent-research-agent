# Case study: Scout Research

**A multi-agent research system that produces cited reports in minutes, with a reviewer agent fact-checking every claim and a person approving both the plan and the result.**

Portfolio project · designed and built by Hamza Alam Khan with an AI-assisted workflow (Claude Code) · Dec 2026 · [README](../README.md) · [Architecture](architecture.md) · [Decisions](DECISIONS.md)

## The problem

Desk research (competitor scans, market overviews, vendor comparisons) takes analysts and founders days. Generic AI research is faster, but it isn't cited, so nobody can check it or put their name to it.

## What I built

A LangGraph workflow with four agents. A planner splits the topic into 3–6 sub-questions with a cost estimate, and a person approves or edits the plan. Researcher agents search and read the web in parallel and take notes with verbatim quotes. A writer drafts only from those notes. A reviewer checks every claim against the quote it cites and sends work back when needed. A person approves the final report, which exports to PDF or Markdown or goes out by email. Every agent step, tool call, token and cost is traced in Langfuse.

## Key decisions

- **Durable runs.** The graph uses a Postgres checkpointer, so a run can wait hours for approval and survive restarts; finished research is never repeated.
- **Citations are checked by the server.** The writer may only cite note markers; the server turns them into links and drops any that don't match a note from the same run.
- **Web content is treated as untrusted.** Page text reaches prompts only after sanitising and wrapping as data, and a note's quote must appear verbatim in the page or it is dropped.
- **Hard budgets** on cost, tokens, model calls, sources and time end a run as a labelled partial report instead of overrunning.
- **One shared rate limiter in Postgres** keeps every worker within the model's free-tier limit.

## Challenges

- **Free hosting sleeps mid-run.** Jobs hold a lease; when the server wakes, the expired lease is picked up and the run resumes from its last checkpoint.
- **Changing the graph can break paused runs.** Each graph has a version, and runs from an older version are failed with a clear message instead of being corrupted.
- **Reproducible evaluation.** Parallel researchers made prompts depend on scheduling order, so recorded answers couldn't be replayed. Prompts were made order-independent, and the committed cache now reproduces every number with no API keys.

## Results

Evaluation with real Gemini and Tavily on 15 research topics, plus 10 drafts with planted errors ([eval/results.md](../eval/results.md)):

- **15 / 15** reports approved; **100%** of citations map to a collected note; **100%** of approved sub-questions answered
- **80.6%** of claims fully supported by their quoted sources, judged by a separate LLM pass; the rest are flagged for the human approver
- The reviewer agent caught **10 / 10** planted errors (changed numbers and dates, fake citations, swapped entities, overstatements) with no false alarms on 12 correct claims
- About **50 s** per quick report (p95 82 s) on free tiers, and **≈ $0.10** per quick report at paid-tier prices (≈ $0.36 estimated for a standard report)

Also measured in tests (55 pytest tests with mocked model and search, plus Playwright):

- Killing the worker mid-research and restarting it resumes the run without repeating finished sub-questions
- Invalid citations are removed and the claim is flagged; the reviewer loop fixes them
- Budgets end runs as labelled partial reports; analysts can't approve reports, and unsupported claims need a logged override

## Stack

Python, LangGraph, Gemini, Tavily, Langfuse, FastAPI, PostgreSQL with a job queue, WeasyPrint, Next.js with shadcn/ui, Docker, GitHub Actions, Azure Container Apps and Key Vault (Bicep).

## Limits and next steps

The evaluation ran at quick depth on Gemini Flash-Lite because of free-tier quotas; standard depth on the default model needs a paid key. No paywalled or login-only sources; no scheduled research or team workspaces yet.

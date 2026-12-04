# Upwork case study (draft)

**Status:** draft. The numbers in brackets come from `make eval` (eval/results.md), which runs once
Gemini and Tavily keys are set.

## Problem
Desk research – competitor scans, market overviews, vendor comparisons, policy summaries – takes
analysts and founders days. Generic AI "research" is faster but uncited, so nobody can check it or
put their name to it.

## Solution
A multi-agent research system with two human checkpoints. A planner splits the topic into
sub-questions and a person approves the plan; researcher agents search and read sources in
parallel and record notes with verbatim quotes; a writer drafts only from those notes with
citations the server verifies; a reviewer agent checks every claim against its quote and sends
work back when needed; a person approves the final report, which exports to PDF and Markdown or
goes out by email. Every step, tool call, token and cost is traced in Langfuse, and runs survive
crashes and can wait for approval for hours.

## Stack
LangGraph (Postgres checkpointer, parallel fan-out, durable interrupts) · Gemini Flash ·
Tavily · Langfuse · FastAPI + Postgres job queue · Next.js + shadcn/ui · WeasyPrint · Docker ·
GitHub Actions · Azure Container Apps + Key Vault (Bicep).

## Result
"Cited reports in ~[N] minutes; 100% valid citations; [X]% of claims supported on 15 topics;
reviewer caught [Y]/10 planted errors; ~$[Z] per report in production (paid tiers)."

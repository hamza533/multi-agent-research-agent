# Evaluation results

Generated 2026-12-06 18:31 UTC by `make eval` · model `gemini-3.5-flash-lite` · mode **real** · graph v1.

## Summary

| Metric | Value |
|---|---|
| Topics run / approved / partial / failed | 15 / 15 / 0 / 0 |
| Citation validity | 100.0% |
| Claim support rate (independent LLM judge) | 80.6% |
| Plan coverage | 100.0% |
| Distinct domains per report (mean) | 5.5 |
| Invalid citations caught and removed by citation mapping | 0 |
| Run time p50 / p95 | replayed from cache – live timing is in the README |
| Tokens per run (mean) | 18,755 |
| Est. paid-tier cost per run (mean / p95) | $0.096 / $0.119 |
| Tavily credits per run (mean) | 6.0 |
| Langfuse units per run (mean) | 20 |

## Reviewer catch rate (planted errors)

**10/10** drafts had every planted error flagged; 0 of 12 correct claims were flagged by mistake.

| Draft | Planted | Caught | Verdicts |
|---|---|---|---|
| p01-number-changed | changed_number | yes | c1: supported, c2: unsupported |
| p02-fake-citation | fake_citation | yes | c1: supported, c2: unsupported, c3: supported |
| p03-not-in-note | not_in_note | yes | c1: supported, c2: unsupported |
| p04-overstatement | overstatement | yes | c1: unsupported, c2: supported |
| p05-wrong-year | changed_date | yes | c1: unsupported, c2: supported |
| p06-two-planted | changed_number, not_in_note | yes | c1: supported, c2: unsupported, c3: unsupported |
| p07-swapped-entity | swapped_entity | yes | c1: unsupported, c2: supported |
| p08-causal-claim | unsupported_causation | yes | c1: supported, c2: unsupported |
| p09-fake-and-number | fake_citation | yes | c1: supported, c2: supported, c3: unsupported |
| p10-partial-truth | overstatement | yes | c1: unsupported, c2: supported |

## Per topic

| Topic | Type | Status | Claims | Supported (judge) | Coverage | Domains | Time (s)* | Cost |
|---|---|---|---|---|---|---|---|---|
| EU AI Act obligations for small SaaS companies | overview | approved | 15 | 73.3% | 100.0% | 6 | replay | $0.096 |
| Comparison of open-source vector databases for a mid-size SaaS in 2026 | comparison | approved | 20 | 80.0% | 100.0% | 6 | replay | $0.119 |
| Market scan of residential heat pumps in the UK | market_scan | approved | 18 | 77.8% | 100.0% | 5 | replay | $0.097 |
| Adoption of passkeys for consumer web logins | overview | approved | 17 | 64.7% | 100.0% | 5 | replay | $0.086 |
| Comparison of open-source LLM evaluation frameworks | comparison | approved | 14 | 78.6% | 100.0% | 4 | replay | $0.091 |
| Market scan of public EV charging networks in Europe | market_scan | approved | 13 | 100.0% | 100.0% | 6 | replay | $0.116 |
| Evidence from four-day work week trials | overview | approved | 16 | 87.5% | 100.0% | 6 | replay | $0.126 |
| Comparison of managed PostgreSQL hosting options for startups | comparison | approved | 18 | 94.4% | 100.0% | 6 | replay | $0.094 |
| Market scan of vertical farming companies | market_scan | approved | 17 | 94.1% | 100.0% | 5 | replay | $0.087 |
| What changed in WCAG 2.2 and what it means for web teams | overview | approved | 16 | 87.5% | 100.0% | 7 | replay | $0.093 |
| Comparison of open-source observability stacks: Grafana LGTM vs SigNoz vs OpenObserve | comparison | approved | 10 | 90.0% | 100.0% | 4 | replay | $0.084 |
| Market scan of AI coding assistants for enterprises | market_scan | approved | 15 | 80.0% | 100.0% | 6 | replay | $0.086 |
| Right-to-repair laws for consumer electronics in the EU and US | overview | approved | 15 | 80.0% | 100.0% | 7 | replay | $0.095 |
| Comparison of static site generators for documentation sites | comparison | approved | 12 | 50.0% | 100.0% | 4 | replay | $0.088 |
| Market scan of cyber insurance for small businesses | market_scan | approved | 16 | 68.8% | 100.0% | 5 | replay | $0.086 |

\* Wall-clock time of a live run; "replay" means every answer came from `eval/cache/`.

## Method

- Each topic runs the full graph at quick depth with both human checkpoints auto-approved (`EVAL_AUTO_APPROVE`, demo mode only) on a separate `research_eval` database.
- Claim support is judged by a separate LLM pass with its own prompt, against the quoted notes each claim cites – not by the in-graph reviewer.
- Costs use paid-tier list prices (Tavily credits, and Gemini tokens at the configured `LLM_PRICE_PER_MTOK_*`, i.e. the production model's price) even though the runs used free tiers. Run times include free-tier rate-limit waits.
- The model is the one shown above. The app's default is `gemini-3.6-flash`; the evaluation used a Flash-Lite model when the free tier's daily quota for the default model (20 requests) was too small for ~150 requests.
- LLM and Tavily responses are cached in `eval/cache/`, so `make eval` reproduces these numbers without keys. Delete the cache to measure again.

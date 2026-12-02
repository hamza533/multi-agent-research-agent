"""Planner agent: topic → 3–6 sub-questions with search intents, an outline and an estimate."""

import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import select

from app import budget, events, llm, tracing
from app.agents.schemas import PlanDraft
from app.config import get_settings
from app.db import session_scope
from app.models import Plan, Run

DEPTH = {
    # sub-questions, sources per sub-question, search queries per sub-question
    "quick": (3, 3, 1),
    "standard": (5, 5, 2),
    "deep": (6, 6, 3),
}
REPORT_TYPES = {
    "overview": "an overview report",
    "comparison": "a comparison report (options side by side, with a recommendation)",
    "market_scan": "a market scan (players, segments, trends, sizing where available)",
}

SYSTEM = (
    "You are the planner in a research team. You break a research topic into focused, "
    "non-overlapping sub-questions that together answer it, each with concrete web search queries, "
    "and propose the report outline. Prefer questions that public web sources can answer. "
    "Write in plain English."
)


def depth_profile(depth: str) -> tuple[int, int, int]:
    n_sq, per_q, queries = DEPTH.get(depth, DEPTH["standard"])
    return n_sq, min(per_q, get_settings().max_sources_per_question), queries


def estimate(n_sub_questions: int, per_question: int, queries: int, loops: int) -> dict[str, Any]:
    """Rough paid-tier estimate shown before approval (SPEC 3.2)."""
    sources = n_sub_questions * per_question
    llm_calls = 1 + n_sub_questions + 2 + loops  # planner, notes per sub-question, write+review
    tokens_in = 1_500 + n_sub_questions * (per_question * 1_600 + 800) + (2 + loops) * 9_000
    tokens_out = 600 + n_sub_questions * 900 + (2 + loops) * 2_500
    credits = n_sub_questions * queries + n_sub_questions * -(-per_question // 5)
    cost = budget.llm_cost(tokens_in, tokens_out) + budget.tavily_cost(credits)
    seconds = llm_calls * max(4.0, 60 / max(get_settings().llm_max_rpm, 1)) + sources * 1.5
    return {
        "sub_questions": n_sub_questions,
        "sources": sources,
        "llm_calls": llm_calls,
        "tokens": tokens_in + tokens_out,
        "tavily_credits": credits,
        "cost_usd": str(cost.quantize(Decimal("0.01"))),
        "minutes_low": max(1, round(seconds / 60)),
        "minutes_high": max(2, round(seconds * 1.4 / 60)),
    }


def _prompt(run: Run, n_sq: int, queries: int) -> str:
    o = run.options
    rules = o.get("rules") or {}
    lines = [
        f"Topic: {run.topic}",
        f"Report type: {REPORT_TYPES.get(o.get('report_type', 'overview'))}",
    ]
    if o.get("focus"):
        lines.append(f"Audience / focus: {o['focus']}")
    if rules.get("recency_months"):
        lines.append(f"Only sources from the last {rules['recency_months']} months.")
    if rules.get("region"):
        lines.append(f"Region: {rules['region']}")
    if rules.get("language"):
        lines.append(f"Language: {rules['language']}")
    lines += [
        "",
        f"Return exactly {n_sq} sub-questions, each with {max(2, queries)} search queries "
        "(short, specific, as you would type them into a search engine).",
        "Return an outline of 3-7 body section headings (the executive summary, the "
        "uncertainties section and the source list are added automatically).",
    ]
    return "\n".join(lines)


def run_planner(run_id: str) -> int:
    with session_scope() as session:
        run = session.get(Run, uuid.UUID(run_id))
        assert run is not None
        existing = session.scalar(select(Plan).where(Plan.run_id == run.id))
        if existing is not None:  # resumed after a crash: the plan is already saved
            return int(existing.version)
        topic, options = run.topic, dict(run.options)
        n_sq, per_q, queries = depth_profile(options.get("depth", "standard"))
        prompt = _prompt(run, n_sq, queries)
    events.emit(run_id, "node.started", {"node": "planner"})
    with tracing.agent_span(run_id, "planner", input={"topic": topic}) as span:
        draft = llm.structured(
            PlanDraft,
            agent="planner",
            run_id=run_id,
            system=SYSTEM,
            prompt=prompt,
            mock={"topic": topic, "n": n_sq, "queries": max(2, queries), **options},
        )
        sub_questions = [
            {
                "id": f"sq{i}",
                "question": " ".join(sq.question.split())[:300],
                "intents": [" ".join(q.split())[:150] for q in sq.intents if q.strip()][
                    : max(1, queries)
                ]
                or [sq.question[:150]],
            }
            for i, sq in enumerate(draft.sub_questions[:6], start=1)
            if sq.question.strip()
        ]
        outline = [" ".join(h.split())[:150] for h in draft.outline if h.strip()][:8] or [
            "Findings"
        ]
        loops = get_settings().max_revision_loops
        est = estimate(len(sub_questions), per_q, queries, loops)
        span.update(output={"sub_questions": len(sub_questions), "estimate": est})
    with session_scope() as session:
        session.add(
            Plan(
                run_id=uuid.UUID(run_id),
                version=1,
                sub_questions=sub_questions,
                outline=outline,
                estimate=est,
            )
        )
    events.emit(
        run_id,
        "plan.ready",
        {"version": 1, "sub_questions": len(sub_questions), "estimate": est},
    )
    events.emit(run_id, "node.finished", {"node": "planner"})
    return 1

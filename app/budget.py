"""Per-run budgets (SPEC 3.9): sources, LLM calls, tokens, estimated cost and active minutes.

Limits are snapshotted on the run when it starts (`runs.budgets`), so changing .env never changes a
run in flight. `check()` runs before every LLM and Tavily call; hitting a limit raises
`BudgetExceeded`, which the graph turns into a partial report instead of a failure.
Usage counters live on the run row and are updated atomically by `record_*`.
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import update

from app.config import get_settings
from app.db import get_sessionmaker
from app.models import LLMUsage, Run

PRICE_UNIT = Decimal(1_000_000)


class BudgetExceeded(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def llm_cost(tokens_in: int, tokens_out: int) -> Decimal:
    s = get_settings()
    return (
        Decimal(tokens_in) * s.llm_price_per_mtok_in
        + Decimal(tokens_out) * s.llm_price_per_mtok_out
    ) / PRICE_UNIT


def tavily_cost(credits: float) -> Decimal:
    return Decimal(str(credits)) * get_settings().tavily_price_per_credit


def active_minutes(run: Run) -> float:
    seconds = run.active_seconds
    if run.active_since is not None:
        seconds += (datetime.now(UTC) - run.active_since).total_seconds()
    return seconds / 60


def check(run_id: uuid.UUID | str, *, new_sources: int = 0) -> None:
    """Raise BudgetExceeded when the run has used up any limit."""
    with get_sessionmaker()() as session:
        run = session.get(Run, uuid.UUID(str(run_id)))
        if run is None:
            return
        b: dict[str, Any] = run.budgets or {}
        if run.est_cost_usd >= Decimal(str(b.get("max_cost_usd", "1e9"))):
            raise BudgetExceeded(f"cost limit (${b['max_cost_usd']}) reached")
        if run.tokens_in + run.tokens_out >= int(b.get("max_tokens", 10**12)):
            raise BudgetExceeded(f"token limit ({int(b['max_tokens']):,}) reached")
        if run.llm_calls >= int(b.get("max_llm_calls", 10**9)):
            raise BudgetExceeded(f"LLM call limit ({b['max_llm_calls']}) reached")
        if active_minutes(run) >= float(b.get("max_minutes", 10**9)):
            raise BudgetExceeded(f"time limit ({b['max_minutes']} min) reached")
        if new_sources:
            from sqlalchemy import func, select

            from app.models import Source

            have = session.scalar(select(func.count(Source.id)).where(Source.run_id == run.id))
            if (have or 0) >= int(b.get("max_sources", 10**9)):
                raise BudgetExceeded(f"source limit ({b['max_sources']}) reached")


def max_sources(run_id: uuid.UUID | str) -> int:
    with get_sessionmaker()() as session:
        run = session.get(Run, uuid.UUID(str(run_id)))
        return int((run.budgets or {}).get("max_sources", 0)) if run else 0


def sources_left(run_id: uuid.UUID | str) -> int:
    from sqlalchemy import func, select

    from app.models import Source

    with get_sessionmaker()() as session:
        run = session.get(Run, uuid.UUID(str(run_id)))
        if run is None:
            return 0
        have = session.scalar(select(func.count(Source.id)).where(Source.run_id == run.id)) or 0
        return max(0, int((run.budgets or {}).get("max_sources", 10**6)) - have)


def record_llm(
    run_id: uuid.UUID | str | None,
    agent: str,
    model: str,
    tokens_in: int,
    tokens_out: int,
    latency_ms: int,
) -> Decimal:
    cost = llm_cost(tokens_in, tokens_out)
    with get_sessionmaker()() as session:
        rid = uuid.UUID(str(run_id)) if run_id else None
        session.add(
            LLMUsage(
                run_id=rid,
                agent=agent,
                kind="llm",
                model=model,
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                cost_usd=cost,
                latency_ms=latency_ms,
            )
        )
        if rid is not None:
            session.execute(
                update(Run)
                .where(Run.id == rid)
                .values(
                    tokens_in=Run.tokens_in + tokens_in,
                    tokens_out=Run.tokens_out + tokens_out,
                    llm_calls=Run.llm_calls + 1,
                    est_cost_usd=Run.est_cost_usd + cost,
                )
            )
        session.commit()
    return cost


def record_tool(
    run_id: uuid.UUID | str, agent: str, tool: str, credits: float, latency_ms: int
) -> Decimal:
    """Record a Tavily call (`tool` = search | extract) and its credits."""
    cost = tavily_cost(credits)
    rid = uuid.UUID(str(run_id))
    counter = Run.search_calls if tool == "search" else Run.extract_calls
    with get_sessionmaker()() as session:
        session.add(
            LLMUsage(
                run_id=rid,
                agent=agent,
                kind=tool,
                model="tavily",
                cost_usd=cost,
                latency_ms=latency_ms,
            )
        )
        session.execute(
            update(Run)
            .where(Run.id == rid)
            .values(
                {
                    counter: counter + 1,
                    Run.tavily_credits: Run.tavily_credits + credits,
                    Run.est_cost_usd: Run.est_cost_usd + cost,
                }
            )
        )
        session.commit()
    return cost

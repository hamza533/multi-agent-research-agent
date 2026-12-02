"""Settings (read-only view of the configuration), users and usage."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import auth, demo
from app.config import get_settings
from app.db import get_db
from app.models import LLMUsage, Run, User
from app.schemas import UserCreate, UserOut

router = APIRouter(tags=["settings"])


@router.get("/settings")
def read_settings(_: User = Depends(auth.current_user)) -> dict[str, Any]:
    s = get_settings()
    return {
        "demo_mode": s.demo_mode,
        "worker_mode": s.worker_mode,
        "llm_model": s.llm_model,
        "llm_max_rpm": s.llm_max_rpm,
        "integrations": {
            "llm": s.llm_provider == "mock" or bool(s.gemini_api_key),
            "llm_provider": s.llm_provider,
            "search": s.search_provider == "mock" or bool(s.tavily_api_key),
            "search_provider": s.search_provider,
            "tracing": s.tracing_enabled,
            "email": bool(s.smtp_host),
        },
        "limits": {
            "research_concurrency": s.research_concurrency,
            "max_sources_per_question": s.max_sources_per_question,
            "max_revision_loops": s.max_revision_loops,
            "min_distinct_domains": s.min_distinct_domains,
            "max_run_cost_usd": str(s.max_run_cost_usd),
            "max_run_minutes": s.max_run_minutes,
            "max_run_sources": s.max_run_sources,
            "max_run_llm_calls": s.max_run_llm_calls,
            "max_run_tokens": s.max_run_tokens,
        },
        "demo": {
            "daily_runs": s.demo_daily_runs,
            "daily_cost_usd": str(s.demo_daily_cost_usd),
            "email_allowlist": sorted(s.email_allowlist) if s.demo_mode else [],
        },
        "retention_days": s.run_retention_days,
    }


@router.get("/users", response_model=list[UserOut])
def list_users(_: User = Depends(auth.require_admin), db: Session = Depends(get_db)) -> list[User]:
    return list(db.scalars(select(User).order_by(User.created_at)))


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    body: UserCreate, _: User = Depends(auth.require_admin), db: Session = Depends(get_db)
) -> User:
    demo.forbid_in_demo("Adding users")
    try:
        return auth.create_user(db, body.email, body.password, list(body.roles), body.name)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "A user with that email exists.") from exc
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


@router.get("/usage/summary")
def usage_summary(
    _: User = Depends(auth.current_user), db: Session = Depends(get_db)
) -> dict[str, Any]:
    since = datetime.now(UTC) - timedelta(days=30)
    rows = db.execute(
        select(
            LLMUsage.agent,
            func.count(LLMUsage.id),
            func.coalesce(func.sum(LLMUsage.tokens_in + LLMUsage.tokens_out), 0),
            func.coalesce(func.sum(LLMUsage.cost_usd), 0),
        )
        .where(LLMUsage.created_at >= since)
        .group_by(LLMUsage.agent)
    ).all()
    runs = db.scalar(select(func.count(Run.id)).where(Run.created_at >= since)) or 0
    return {
        "days": 30,
        "runs": runs,
        "cost_today_usd": str(demo.cost_today(db)),
        "by_agent": [
            {"agent": a, "calls": c, "tokens": int(t), "cost_usd": str(Decimal(str(cost)))}
            for a, c, t, cost in rows
        ],
    }

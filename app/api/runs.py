"""Runs: start, plan checkpoint, report checkpoint, live events (SSE) and run detail."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import auth, budget, demo, events, jobs, tracing
from app.config import get_settings
from app.db import get_db
from app.graph.version import GRAPH_VERSION
from app.models import AuditEvent, LLMUsage, Note, Plan, Report, Run, Source, User
from app.schemas import (
    EventOut,
    PlanDecision,
    PlanEdit,
    PlanOut,
    ReportDecision,
    RunCreate,
    RunDetail,
    RunList,
    RunSummary,
    UsageByAgent,
)

router = APIRouter(prefix="/runs", tags=["runs"])


def budgets_snapshot() -> dict[str, Any]:
    s = get_settings()
    return {
        "max_cost_usd": str(s.max_run_cost_usd),
        "max_minutes": s.max_run_minutes,
        "max_sources": s.max_run_sources,
        "max_llm_calls": s.max_run_llm_calls,
        "max_tokens": s.max_run_tokens,
        "max_sources_per_question": s.max_sources_per_question,
        "max_revision_loops": s.max_revision_loops,
        "min_distinct_domains": s.min_distinct_domains,
        "research_concurrency": s.research_concurrency,
    }


def get_run(db: Session, run_id: uuid.UUID) -> Run:
    run = db.get(Run, run_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that run.")
    return run


def latest_plan(db: Session, run_id: uuid.UUID) -> Plan | None:
    return db.scalar(select(Plan).where(Plan.run_id == run_id).order_by(Plan.version.desc()))


def latest_report(db: Session, run_id: uuid.UUID) -> Report | None:
    return db.scalar(select(Report).where(Report.run_id == run_id).order_by(Report.version.desc()))


def _counts(db: Session, run_ids: list[uuid.UUID]) -> dict[uuid.UUID, tuple[int, int]]:
    if not run_ids:
        return {}
    sources = dict(
        db.execute(
            select(Source.run_id, func.count(Source.id))
            .where(Source.run_id.in_(run_ids))
            .group_by(Source.run_id)
        ).all()
    )
    notes = dict(
        db.execute(
            select(Note.run_id, func.count(Note.id))
            .where(Note.run_id.in_(run_ids))
            .group_by(Note.run_id)
        ).all()
    )
    return {r: (int(sources.get(r, 0)), int(notes.get(r, 0))) for r in run_ids}


def summary(run: Run, counts: tuple[int, int] = (0, 0)) -> dict[str, Any]:
    return {
        "id": run.id,
        "topic": run.topic,
        "status": run.status,
        "report_type": run.options.get("report_type", "overview"),
        "depth": run.options.get("depth", "standard"),
        "created_at": run.created_at,
        "finished_at": run.finished_at,
        "created_by": run.creator.name if run.creator else None,
        "est_cost_usd": run.est_cost_usd,
        "sources": counts[0],
        "notes": counts[1],
        "is_example": run.is_example,
    }


@router.post("", response_model=RunSummary, status_code=status.HTTP_201_CREATED)
def create_run(
    body: RunCreate,
    request: Request,
    user: User = Depends(auth.require_analyst),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    ip = auth.client_ip(request)
    demo.check_run_allowed(db, ip, body.depth)
    run_id = uuid.uuid4()
    run = Run(
        id=run_id,
        topic=body.topic,
        options=body.model_dump(exclude={"topic"}),
        status="planning",
        budgets=budgets_snapshot(),
        graph_version=GRAPH_VERSION,
        langfuse_trace_id=tracing.trace_id_for(run_id),
        created_by=user.id,
        client_ip_hash=demo.ip_hash(ip),
    )
    db.add(run)
    db.commit()
    events.emit(run.id, "run.status", {"status": "planning"})
    jobs.enqueue(db, "run_graph", {"run_id": str(run.id)}, f"run:{run.id}:start")
    db.commit()
    db.refresh(run)
    return summary(run)


@router.get("", response_model=RunList)
def list_runs(
    q: str = Query(default="", max_length=200),
    status_filter: str = Query(default="", alias="status", max_length=40),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(auth.current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    query = select(Run).where(Run.is_example.is_(False))
    if q:
        query = query.where(Run.topic.ilike(f"%{q}%"))
    if status_filter == "active":
        query = query.where(
            Run.status.not_in(("approved", "rejected", "cancelled", "failed", "partial"))
        )
    elif status_filter:
        query = query.where(Run.status == status_filter)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = list(db.scalars(query.order_by(Run.created_at.desc()).limit(limit).offset(offset)))
    counts = _counts(db, [r.id for r in rows])
    return {"items": [summary(r, counts[r.id]) for r in rows], "total": total}


@router.get("/{run_id}", response_model=RunDetail)
def run_detail(
    run_id: uuid.UUID, user: User = Depends(auth.current_user), db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = get_run(db, run_id)
    plan = latest_plan(db, run_id)
    report = latest_report(db, run_id)
    usage_rows = db.execute(
        select(
            LLMUsage.agent,
            func.count(LLMUsage.id),
            func.coalesce(func.sum(LLMUsage.tokens_in + LLMUsage.tokens_out), 0),
            func.coalesce(func.sum(LLMUsage.cost_usd), 0),
            func.coalesce(func.sum(LLMUsage.latency_ms), 0),
        )
        .where(LLMUsage.run_id == run_id)
        .group_by(LLMUsage.agent)
    ).all()
    counts = _counts(db, [run_id])[run_id]
    return {
        **summary(run, counts),
        "options": run.options,
        "budgets": run.budgets,
        "tokens_in": run.tokens_in,
        "tokens_out": run.tokens_out,
        "llm_calls": run.llm_calls,
        "search_calls": run.search_calls,
        "extract_calls": run.extract_calls,
        "active_seconds": round(budget.active_minutes(run) * 60, 1),
        "partial_reason": run.partial_reason,
        "error": run.error,
        "trace_url": tracing.trace_url(run.langfuse_trace_id),
        "graph_version": run.graph_version,
        "plan": PlanOut.model_validate(plan) if plan else None,
        "latest_report_version": report.version if report else None,
        "usage_by_agent": [
            UsageByAgent(agent=a, calls=c, tokens=int(t), cost_usd=Decimal(str(cost)), ms=int(ms))
            for a, c, t, cost, ms in usage_rows
        ],
        "can_approve_plan": user.has_role("analyst") and run.status == "awaiting_plan_approval",
        "can_review_report": user.has_role("reviewer") and run.status == "awaiting_report_approval",
    }


# ---- Checkpoint 1: plan -----------------------------------------------------------------------


def _normalise_sub_questions(items: list[Any]) -> list[dict[str, Any]]:
    result = []
    for i, sq in enumerate(items, start=1):
        result.append({"id": f"sq{i}", "question": sq.question, "intents": sq.intents[:5]})
    return result


@router.post("/{run_id}/plan/decision", response_model=RunSummary)
def decide_plan(
    run_id: uuid.UUID,
    body: PlanDecision,
    user: User = Depends(auth.require_analyst),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    run = db.scalar(select(Run).where(Run.id == run_id).with_for_update(of=Run))
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that run.")
    if run.status != "awaiting_plan_approval":
        raise HTTPException(status.HTTP_409_CONFLICT, "This plan is no longer waiting for review.")
    plan = latest_plan(db, run_id)
    if plan is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "The plan isn't ready yet.")
    if body.action == "approve" and body.edits is not None:
        plan = Plan(
            run_id=run_id,
            version=plan.version + 1,
            sub_questions=_normalise_sub_questions(body.edits.sub_questions),
            outline=body.edits.outline,
            estimate=plan.estimate,
            created_by=user.email,
        )
        db.add(plan)
        db.flush()
    if body.action == "approve":
        plan.approved_by = user.id
        plan.approved_at = datetime.now(UTC)
        run.status = "researching"
        resume = {"action": "approve", "plan_version": plan.version, "by": user.email}
    else:
        run.status = "cancelled"
        run.finished_at = datetime.now(UTC)
        resume = {"action": "cancel", "plan_version": plan.version, "by": user.email}
        db.add(
            AuditEvent(
                run_id=run_id,
                actor_id=user.id,
                actor_email=user.email,
                action="cancel_run",
                detail={},
            )
        )
    jobs.enqueue(
        db,
        "run_graph",
        {"run_id": str(run_id), "resume": resume},
        f"run:{run_id}:plan:{plan.version}:{body.action}",
    )
    db.commit()
    events.emit(
        run_id,
        "checkpoint.resolved",
        {"checkpoint": "plan", "decision": body.action, "plan_version": plan.version},
    )
    events.emit(run_id, "run.status", {"status": run.status})
    return summary(run)


@router.put("/{run_id}/plan", response_model=PlanOut)
def save_plan_draft(
    run_id: uuid.UUID,
    edits: PlanEdit,
    user: User = Depends(auth.require_analyst),
    db: Session = Depends(get_db),
) -> Plan:
    """Save edits without approving ("Save edits as draft")."""
    run = get_run(db, run_id)
    if run.status != "awaiting_plan_approval":
        raise HTTPException(status.HTTP_409_CONFLICT, "This plan is no longer waiting for review.")
    current = latest_plan(db, run_id)
    if current is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "The plan isn't ready yet.")
    plan = Plan(
        run_id=run_id,
        version=current.version + 1,
        sub_questions=_normalise_sub_questions(edits.sub_questions),
        outline=edits.outline,
        estimate=current.estimate,
        created_by=user.email,
    )
    db.add(plan)
    db.commit()
    events.emit(run_id, "plan.edited", {"version": plan.version, "by": user.name})
    return plan


# ---- Checkpoint 2: report ---------------------------------------------------------------------


@router.post("/{run_id}/report/decision", response_model=RunSummary)
def decide_report(
    run_id: uuid.UUID,
    body: ReportDecision,
    user: User = Depends(auth.require_reviewer),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    run = db.scalar(select(Run).where(Run.id == run_id).with_for_update(of=Run))
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that run.")
    if run.status != "awaiting_report_approval":
        raise HTTPException(status.HTTP_409_CONFLICT, "This report is not waiting for review.")
    report = latest_report(db, run_id)
    if report is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "There is no report to review yet.")
    unsupported = [c for c in report.claims if c.get("support") == "unsupported"]
    detail: dict[str, Any] = {"version": report.version}
    if body.action == "approve":
        if unsupported and not body.override_reason.strip():
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"{len(unsupported)} claim(s) are unsupported by their sources. Fix them with "
                "“Request changes”, or approve with an override reason (it is logged).",
            )
        if unsupported:
            report.override_reason = body.override_reason.strip()
            detail.update(unsupported=len(unsupported), reason=report.override_reason)
            db.add(
                AuditEvent(
                    run_id=run_id,
                    actor_id=user.id,
                    actor_email=user.email,
                    action="override_unsupported",
                    detail=detail,
                )
            )
        run.status = "approved"
        report.status = "approved"
        report.approved_by = user.id
        report.approved_at = datetime.now(UTC)
    elif body.action == "request_changes":
        if not body.comment.strip():
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "Say what should change in a comment."
            )
        report.human_comment = body.comment.strip()
        run.status = "writing"
    else:
        report.human_comment = body.comment.strip() or None
        report.status = "rejected"
        run.status = "rejected"
        db.add(
            AuditEvent(
                run_id=run_id,
                actor_id=user.id,
                actor_email=user.email,
                action="reject_report",
                detail=detail,
            )
        )
    resume = {
        "action": body.action,
        "version": report.version,
        "comment": body.comment.strip(),
        "by": user.email,
        "user_id": str(user.id),
    }
    jobs.enqueue(
        db,
        "run_graph",
        {"run_id": str(run_id), "resume": resume},
        f"run:{run_id}:report:{report.version}:{body.action}",
    )
    db.commit()
    events.emit(
        run_id,
        "checkpoint.resolved",
        {"checkpoint": "report", "decision": body.action, "version": report.version},
    )
    return summary(run)


# ---- Events -----------------------------------------------------------------------------------


@router.get("/{run_id}/events")
def stream_events(
    run_id: uuid.UUID,
    after: int = Query(default=0, ge=0),
    last_event_id: str | None = Header(default=None),
    _: User = Depends(auth.current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Server-Sent Events. Replays stored events after `after` (or the `Last-Event-ID` header the
    browser sends on reconnect), then streams new ones until the run finishes."""
    get_run(db, run_id)
    start = after
    if last_event_id and last_event_id.isdigit():
        start = max(start, int(last_event_id))
    return StreamingResponse(
        events.stream(run_id, start),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


@router.get("/{run_id}/events.json", response_model=list[EventOut])
def list_events(
    run_id: uuid.UUID,
    after: int = Query(default=0, ge=0),
    types: str = Query(default="", max_length=300),
    _: User = Depends(auth.current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    get_run(db, run_id)
    rows = events.list_events(db, run_id, after)
    wanted = {t for t in types.split(",") if t}
    return [events.to_dict(e) for e in rows if not wanted or e.type in wanted]


@router.get("/{run_id}/audit")
def audit_log(
    run_id: uuid.UUID, _: User = Depends(auth.current_user), db: Session = Depends(get_db)
) -> list[dict[str, Any]]:
    rows = db.scalars(select(AuditEvent).where(AuditEvent.run_id == run_id).order_by(AuditEvent.id))
    return [
        {"action": a.action, "actor": a.actor_email, "detail": a.detail, "at": a.created_at}
        for a in rows
    ]

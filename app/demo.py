"""Demo-mode guards (CONVENTIONS section 4.7, SPEC section 7) and the retention purge job.

Both use the database, not process memory, so they hold across API replicas.
"""

import hashlib
import logging
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AuthSession, Job, LLMUsage, LoginAttempt, RateSlot, Run

log = logging.getLogger(__name__)

DEMO_DEPTHS = ("quick", "standard")


def start_of_day() -> datetime:
    return datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)


def ip_hash(ip: str) -> str:
    key = get_settings().session_secret.encode()
    return hashlib.sha256(key + ip.encode()).hexdigest()


def cost_today(session: Session) -> Decimal:
    total = session.scalar(
        select(func.coalesce(func.sum(LLMUsage.cost_usd), 0)).where(
            LLMUsage.created_at >= start_of_day()
        )
    )
    return Decimal(str(total or 0))


def check_run_allowed(session: Session, ip: str, depth: str) -> None:
    """Raise 403/429 when the demo's limits would be exceeded. No-op outside demo mode."""
    settings = get_settings()
    if not settings.demo_mode:
        return
    if depth not in DEMO_DEPTHS:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "The demo supports Quick and Standard depth only."
        )
    runs_today = (
        session.scalar(
            select(func.count(Run.id)).where(
                Run.created_at >= start_of_day(), Run.is_example.is_(False)
            )
        )
        or 0
    )
    if runs_today >= settings.demo_daily_runs:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"The demo allows {settings.demo_daily_runs} new research runs a day and today's are "
            "used up. It resets at midnight UTC; the example reports in the Library are always "
            "available.",
        )
    since = datetime.now(UTC) - timedelta(hours=1)
    from_ip = (
        session.scalar(
            select(func.count(Run.id)).where(
                Run.client_ip_hash == ip_hash(ip), Run.created_at >= since
            )
        )
        or 0
    )
    if from_ip >= settings.demo_runs_per_ip_hour:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "You've started several runs in the last hour. Please try again a little later.",
        )
    if cost_today(session) >= settings.demo_daily_cost_usd:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "The demo has reached today's cost limit. It resets at midnight UTC.",
        )


def check_recipients(recipients: list[str]) -> None:
    settings = get_settings()
    if not settings.demo_mode:
        return
    allowed = settings.email_allowlist
    blocked = [r for r in recipients if r.lower() not in allowed]
    if blocked:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "In the demo, reports can only be emailed to the allow-listed address"
            + (f" ({', '.join(sorted(allowed))})." if allowed else "."),
        )


def forbid_in_demo(action: str) -> None:
    if get_settings().demo_mode:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"{action} isn't available in the demo.")


def delete_checkpoints(session: Session, thread_ids: list[str]) -> None:
    """Remove LangGraph checkpoints for finished/expired runs (tables owned by PostgresSaver)."""
    if not thread_ids:
        return
    for table in ("checkpoint_writes", "checkpoint_blobs", "checkpoints"):
        session.execute(
            text(f"DELETE FROM {table} WHERE thread_id = ANY(:ids)"),  # noqa: S608 (fixed names)
            {"ids": thread_ids},
        )


def purge_expired(session: Session) -> int:
    """Delete runs older than RUN_RETENTION_DAYS (with their events, plans, sources, notes,
    reports, deliveries and checkpoints), plus expired sessions, old login attempts, finished jobs
    and rate-limit slots. Example reports are kept."""
    settings = get_settings()
    now = datetime.now(UTC)
    cutoff = now - timedelta(days=settings.run_retention_days)
    expired = list(
        session.scalars(select(Run.id).where(Run.created_at < cutoff, Run.is_example.is_(False)))
    )
    if expired:
        delete_checkpoints(session, [str(r) for r in expired])
        session.execute(delete(Run).where(Run.id.in_(expired)))
    session.execute(delete(AuthSession).where(AuthSession.expires_at < now))
    session.execute(delete(LoginAttempt).where(LoginAttempt.created_at < now - timedelta(days=1)))
    session.execute(
        delete(Job).where(Job.status == "done", Job.updated_at < now - timedelta(days=7))
    )
    session.execute(delete(RateSlot).where(RateSlot.created_at < now - timedelta(minutes=5)))
    session.commit()
    if expired:
        log.info("purged expired runs", extra={"count": len(expired)})
    return len(expired)

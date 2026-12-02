"""Postgres-backed job queue (CONVENTIONS section 10).

- `enqueue` is idempotent: a second enqueue with the same key is a no-op.
- `claim` takes the oldest due job with SELECT ... FOR UPDATE SKIP LOCKED, so several workers never
  take the same job. A `running` job whose lease has expired (its worker died) is claimed again.
- `fail` retries with exponential backoff and jitter, and parks the job as `dead` after
  `max_attempts` (the dead-letter status).
"""

import random
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import and_, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Job


def now() -> datetime:
    return datetime.now(UTC)


def enqueue(
    session: Session,
    kind: str,
    payload: dict[str, Any],
    idempotency_key: str,
    max_attempts: int | None = None,
) -> None:
    session.execute(
        insert(Job)
        .values(
            kind=kind,
            payload=payload,
            idempotency_key=idempotency_key,
            status="queued",
            attempts=0,
            max_attempts=max_attempts or get_settings().job_max_attempts,
            run_after=now(),
            created_at=now(),
            updated_at=now(),
        )
        .on_conflict_do_nothing(index_elements=["idempotency_key"])
    )


def claim(session: Session, worker_id: str) -> Job | None:
    lease_cutoff = now() - timedelta(seconds=get_settings().job_lease_seconds)
    job = session.scalars(
        select(Job)
        .where(
            or_(
                and_(Job.status == "queued", Job.run_after <= now()),
                and_(Job.status == "running", Job.locked_at < lease_cutoff),
            )
        )
        .order_by(Job.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    ).first()
    if job is None:
        session.rollback()
        return None
    job.status = "running"
    job.attempts += 1
    job.locked_at = now()
    job.locked_by = worker_id
    session.commit()
    return job


def complete(session: Session, job_id: int) -> None:
    session.execute(
        update(Job)
        .where(Job.id == job_id)
        .values(status="done", locked_at=None, last_error=None, updated_at=now())
    )
    session.commit()


def fail(session: Session, job_id: int, error: str, permanent: bool = False) -> bool:
    """Record a failure. Returns True when the job is now dead (no more retries)."""
    job = session.get(Job, job_id)
    if job is None:
        return True
    dead = permanent or job.attempts >= job.max_attempts
    job.last_error = error[:2000]
    job.locked_at = None
    if dead:
        job.status = "dead"
    else:
        delay = min(300.0, 5.0 * 2 ** (job.attempts - 1)) * random.uniform(0.5, 1.0)  # noqa: S311
        job.status = "queued"
        job.run_after = now() + timedelta(seconds=delay)
    session.commit()
    return dead


def release(session: Session, job_id: int) -> None:
    """Hand a job back to the queue without counting the attempt (graceful shutdown)."""
    job = session.get(Job, job_id)
    if job is not None and job.status == "running":
        job.status = "queued"
        job.attempts = max(0, job.attempts - 1)
        job.locked_at = None
        job.run_after = now()
        session.commit()


def heartbeat(session: Session, job_id: int, worker_id: str) -> bool:
    """Extend the lease of a long job (a graph run can take minutes). Returns False when the job
    is no longer ours (its lease expired and another worker took it)."""
    result = session.execute(
        update(Job)
        .where(Job.id == job_id, Job.status == "running", Job.locked_by == worker_id)
        .values(locked_at=now())
    )
    session.commit()
    return bool(result.rowcount)  # type: ignore[attr-defined]

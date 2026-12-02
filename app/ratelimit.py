"""Global LLM rate limiter: a sliding one-minute window in Postgres, shared by every process.

`acquire()` takes a transaction-scoped advisory lock, counts the slots used in the last 60 s and
either records a new slot or sleeps until the oldest one leaves the window. The Gemini free tier's
per-minute limit is per API key, so an in-process limiter would not be enough once the API's
embedded worker and a separate worker run at the same time.
"""

import logging
import time
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, text

from app.db import get_sessionmaker
from app.models import RateSlot

log = logging.getLogger(__name__)

WINDOW = timedelta(seconds=60)


class RateLimitTimeout(Exception):
    pass


def acquire(bucket: str, per_minute: int, max_wait_seconds: float = 300.0) -> float:
    """Block until a slot is free. Returns the seconds waited."""
    started = time.monotonic()
    while True:
        with get_sessionmaker()() as session:
            session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": bucket})
            since = datetime.now(UTC) - WINDOW
            used, oldest = session.execute(
                select(func.count(RateSlot.id), func.min(RateSlot.created_at)).where(
                    RateSlot.bucket == bucket, RateSlot.created_at > since
                )
            ).one()
            if used < per_minute:
                session.add(RateSlot(bucket=bucket))
                session.commit()
                return time.monotonic() - started
            session.commit()
        wait = max(0.2, ((oldest + WINDOW) - datetime.now(UTC)).total_seconds() + 0.05)
        if time.monotonic() - started + wait > max_wait_seconds:
            raise RateLimitTimeout(f"no {bucket} slot free within {max_wait_seconds:.0f}s")
        log.info("rate limited", extra={"bucket": bucket, "wait_s": round(wait, 1)})
        time.sleep(wait)

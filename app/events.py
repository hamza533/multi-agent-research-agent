"""Run events: stored in `run_events` and streamed to the UI over Server-Sent Events.

Events are committed in their own short transaction, so the UI sees progress while a node is
still working. `seq` comes from `runs.event_seq` (row-locked increment), so parallel researchers
never produce duplicate or out-of-order sequence numbers. Payloads carry IDs and short labels
only, never page text.
"""

import asyncio
import json
import logging
import uuid
from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.db import get_sessionmaker
from app.models import TERMINAL_STATUSES, Run, RunEvent

log = logging.getLogger(__name__)

POLL_SECONDS = 1.0
KEEPALIVE_SECONDS = 15.0


def emit(run_id: uuid.UUID | str, type_: str, payload: dict[str, Any] | None = None) -> int:
    """Append an event and return its seq."""
    rid = uuid.UUID(str(run_id))
    with get_sessionmaker()() as session:
        seq = session.scalar(
            update(Run)
            .where(Run.id == rid)
            .values(event_seq=Run.event_seq + 1)
            .returning(Run.event_seq)
        )
        if seq is None:
            session.rollback()
            return 0
        session.add(RunEvent(run_id=rid, seq=seq, type=type_, payload=payload or {}))
        session.commit()
        return int(seq)


def set_status(run_id: uuid.UUID | str, status: str, **extra: Any) -> None:
    rid = uuid.UUID(str(run_id))
    with get_sessionmaker()() as session:
        values: dict[str, Any] = {"status": status, **extra}
        if status in TERMINAL_STATUSES:
            from app.jobs import now

            values.setdefault("finished_at", now())
        session.execute(update(Run).where(Run.id == rid).values(**values))
        session.commit()
    payload: dict[str, Any] = {"status": status}
    if extra.get("partial_reason"):
        payload["partial_reason"] = extra["partial_reason"]
    emit(rid, "run.status", payload)


def list_events(session: Session, run_id: uuid.UUID, after: int = 0) -> list[RunEvent]:
    return list(
        session.scalars(
            select(RunEvent)
            .where(RunEvent.run_id == run_id, RunEvent.seq > after)
            .order_by(RunEvent.seq)
            .limit(500)
        )
    )


def to_dict(event: RunEvent) -> dict[str, Any]:
    return {"seq": event.seq, "type": event.type, "payload": event.payload, "ts": event.ts}


def format_sse(event: RunEvent) -> str:
    data = json.dumps(to_dict(event), default=str, separators=(",", ":"))
    return f"id: {event.seq}\nevent: {event.type}\ndata: {data}\n\n"


async def stream(run_id: uuid.UUID, after: int, once: bool = False) -> AsyncIterator[str]:
    """Replay events after `after`, then poll for new ones. Ends a few seconds after the run
    reaches a terminal status. `once` (tests) stops after the first replay."""
    last = after
    idle = 0.0
    yield "retry: 3000\n\n"
    while True:
        with get_sessionmaker()() as session:
            events = list_events(session, run_id, last)
            status = session.scalar(select(Run.status).where(Run.id == run_id))
        for event in events:
            last = event.seq
            yield format_sse(event)
        if once or status is None:
            return
        if events:
            idle = 0.0
            continue
        if status in TERMINAL_STATUSES:
            yield "event: end\ndata: {}\n\n"
            return
        await asyncio.sleep(POLL_SECONDS)
        idle += POLL_SECONDS
        if idle >= KEEPALIVE_SECONDS:
            idle = 0.0
            yield ": keepalive\n\n"

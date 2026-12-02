"""Runs the graph for one `run_graph` job, with the Postgres checkpointer.

A job is one of: start a run, resume it with a human decision, or continue it after a crash.
The checkpointer decides which: an empty thread starts from the input; a thread waiting at an
interrupt gets `Command(resume=decision)`; a thread with pending work (a worker died mid-run) is
continued with `invoke(None)`, which re-runs only the tasks that hadn't finished – researchers that
completed before the crash keep their saved writes and are not repeated.
"""

import logging
import uuid
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import Command
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from sqlalchemy import update

from app import events, tracing
from app.config import get_settings
from app.db import session_scope
from app.graph.build import build_graph
from app.graph.version import GRAPH_VERSION
from app.models import TERMINAL_STATUSES, Run
from app.worker import PermanentJobError

log = logging.getLogger(__name__)

CHECKPOINT_STATUS = {"plan": "awaiting_plan_approval", "report": "awaiting_report_approval"}


@lru_cache
def _pool() -> ConnectionPool:
    settings = get_settings()
    return ConnectionPool(
        settings.psycopg_url,
        min_size=1,
        max_size=settings.research_concurrency + 4,
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
        open=True,
    )


@lru_cache
def get_graph() -> CompiledStateGraph[Any, Any, Any, Any]:
    """The compiled graph. Always backed by PostgresSaver – never an in-memory checkpointer."""
    checkpointer = PostgresSaver(_pool())  # type: ignore[arg-type]
    return build_graph().compile(checkpointer=checkpointer)


def config_for(run_id: str) -> dict[str, Any]:
    return {
        "configurable": {"thread_id": run_id},
        # Not RESEARCH_CONCURRENCY: LangGraph's max_concurrency also queues the checkpoint saves
        # of finished tasks behind running ones. Researchers are gated by a semaphore instead
        # (app/graph/build.py), so a finished researcher's result is saved at once.
        "max_concurrency": 16,
        "recursion_limit": 80,
        "run_name": "research-run",
    }


def _start_clock(run_uuid: uuid.UUID) -> None:
    now = datetime.now(UTC)
    with session_scope() as session:
        run = session.get(Run, run_uuid)
        if run is None:
            return
        if run.active_since is not None:  # the previous job died without stopping the clock
            run.active_seconds += (now - run.active_since).total_seconds()
        run.active_since = now


def _stop_clock(run_uuid: uuid.UUID) -> None:
    with session_scope() as session:
        run = session.get(Run, run_uuid)
        if run is not None and run.active_since is not None:
            run.active_seconds += (datetime.now(UTC) - run.active_since).total_seconds()
            run.active_since = None


def handle_job(payload: dict[str, Any]) -> None:
    run_id = str(payload["run_id"])
    run_uuid = uuid.UUID(run_id)
    resume = payload.get("resume")
    with session_scope() as session:
        run = session.get(Run, run_uuid)
        if run is None:
            raise PermanentJobError(f"run {run_id} does not exist")
        if run.graph_version != GRAPH_VERSION:
            raise PermanentJobError(
                f"run was checkpointed by graph v{run.graph_version}; this worker runs "
                f"v{GRAPH_VERSION}. See docs/DECISIONS.md 'Graph versions'."
            )
        status = run.status

    graph = get_graph()
    config = config_for(run_id)
    snapshot = graph.get_state(config)  # type: ignore[arg-type]
    graph_input: Any
    if resume is not None:
        if snapshot.interrupts:
            graph_input = Command(resume=resume)
        elif snapshot.next:
            graph_input = None  # the resume was applied before a crash; continue
            events.emit(run_id, "run.resumed", {"from": sorted(set(snapshot.next))})
        else:
            log.info("nothing to resume", extra={"run_id": run_id})
            return
    elif not snapshot.values and not snapshot.next:
        if status in TERMINAL_STATUSES:
            return
        graph_input = {"run_id": run_id, "research": {}, "log": []}
    elif snapshot.interrupts:
        log.info("run is waiting for a human", extra={"run_id": run_id})
        return
    elif snapshot.next:
        graph_input = None  # crash recovery
        events.emit(run_id, "run.resumed", {"from": sorted(set(snapshot.next))})
    else:
        return

    _start_clock(run_uuid)
    try:
        with tracing.agent_span(run_id, "research-run", input={"resume": bool(resume)}):
            graph.invoke(graph_input, config, durability="sync")  # type: ignore[call-overload]
    finally:
        _stop_clock(run_uuid)
        tracing.flush()

    after = graph.get_state(config)  # type: ignore[arg-type]
    if after.interrupts:
        value = after.interrupts[0].value or {}
        checkpoint = value.get("checkpoint", "plan")
        with session_scope() as session:
            session.execute(
                update(Run).where(Run.id == run_uuid).values(status=CHECKPOINT_STATUS[checkpoint])
            )
        events.emit(run_id, "run.status", {"status": CHECKPOINT_STATUS[checkpoint]})
        events.emit(run_id, "checkpoint.waiting", value)

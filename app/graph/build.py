"""The research graph (see docs/architecture.md).

planner → plan_review (interrupt 1) → Send(researcher) per sub-question → collect → writer ⇄
reviewer (≤ MAX_REVISION_LOOPS) → report_review (interrupt 2) → finalize, or partial_report when a
budget is hit. Nodes are thin: they call the agents in app/agents and return small state updates.

Changing node names, edges or state keys can break resuming paused runs: bump GRAPH_VERSION
(app/graph/version.py) and record it in docs/DECISIONS.md.
"""

import operator
import os
import threading
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Annotated, Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Send, interrupt
from sqlalchemy import select, update

from app import events
from app.agents import planner, researcher, reviewer, writer
from app.budget import BudgetExceeded
from app.config import get_settings
from app.db import session_scope
from app.models import Plan, Report, Run


def merge_dicts(left: dict[str, Any] | None, right: dict[str, Any] | None) -> dict[str, Any]:
    return {**(left or {}), **(right or {})}


def first_reason(left: str | None, right: str | None) -> str | None:
    return left or right


class ResearchState(TypedDict, total=False):
    run_id: str
    plan_version: int
    research: Annotated[dict[str, Any], merge_dicts]
    research_round: int
    targets: list[str]
    report_version: int
    revision_loops: int
    feedback: dict[str, Any] | None
    route: str
    partial_reason: Annotated[str | None, first_reason]
    outcome: str | None
    log: Annotated[list[str], operator.add]


class ResearchTask(TypedDict, total=False):
    run_id: str
    sub_question: dict[str, Any]
    round: int
    order: int  # position in this fan-out (older checkpoints don't have it)


def _budgets(run_id: str) -> dict[str, Any]:
    with session_scope() as session:
        run = session.get(Run, uuid.UUID(run_id))
        assert run is not None
        return dict(run.budgets or {})


def _sub_questions(run_id: str, plan_version: int) -> list[dict[str, Any]]:
    with session_scope() as session:
        plan = session.scalar(
            select(Plan).where(Plan.run_id == uuid.UUID(run_id), Plan.version == plan_version)
        )
        assert plan is not None
        return list(plan.sub_questions)


# ---- nodes --------------------------------------------------------------------------------------


def planner_node(state: ResearchState) -> dict[str, Any]:
    try:
        version = planner.run_planner(state["run_id"])
    except BudgetExceeded as exc:
        return {"partial_reason": exc.reason}
    return {"plan_version": version, "log": ["planner"]}


def plan_review_node(state: ResearchState) -> dict[str, Any]:
    if state.get("partial_reason"):
        return {}
    if get_settings().eval_auto_approve:
        decision: dict[str, Any] = {
            "action": "approve",
            "plan_version": state["plan_version"],
            "by": "eval-auto-approve",
        }
        with session_scope() as session:
            session.execute(
                update(Plan)
                .where(
                    Plan.run_id == uuid.UUID(state["run_id"]), Plan.version == state["plan_version"]
                )
                .values(approved_at=datetime.now(UTC))
            )
    else:
        # The runner sees this interrupt, sets the run to awaiting_plan_approval and ends the job.
        decision = interrupt({"checkpoint": "plan", "plan_version": state["plan_version"]})
    if decision.get("action") != "approve":
        return {"outcome": "cancelled"}
    version = int(decision["plan_version"])
    targets = [sq["id"] for sq in _sub_questions(state["run_id"], version)]
    events.set_status(state["run_id"], "researching")
    return {
        "plan_version": version,
        "targets": targets,
        "research_round": 0,
        "revision_loops": 0,
        "log": ["plan_approved"],
    }


_slots: threading.BoundedSemaphore | None = None
_slots_lock = threading.Lock()


def research_slots() -> threading.BoundedSemaphore:
    """At most RESEARCH_CONCURRENCY researchers work at once in this process (a worker runs one
    job, so one run, at a time)."""
    global _slots
    with _slots_lock:
        if _slots is None:
            _slots = threading.BoundedSemaphore(get_settings().research_concurrency)
        return _slots


_turns: dict[tuple[str, int], int] = {}
_turn_cond = threading.Condition()


@contextmanager
def research_turn(run_id: str, round_: int, order: int) -> Iterator[None]:
    """With EVAL_ORDERED_RESEARCH set (make eval only), researchers of a round run strictly in
    sub-question order, so de-duplication between them – and so every prompt – is the same on
    every run and the eval cache replays exactly. Production keeps the parallel scheduling."""
    if not os.environ.get("EVAL_ORDERED_RESEARCH"):
        yield
        return
    key = (run_id, round_)
    deadline = time.monotonic() + 900
    with _turn_cond:
        while _turns.get(key, 0) < order and time.monotonic() < deadline:
            _turn_cond.wait(timeout=1.0)
    try:
        yield
    finally:
        with _turn_cond:
            _turns[key] = max(_turns.get(key, 0), order + 1)
            _turn_cond.notify_all()


def researcher_node(task: ResearchTask) -> dict[str, Any]:
    sq = task["sub_question"]
    events.emit(task["run_id"], "node.queued", {"node": "researcher", "sub_question_id": sq["id"]})
    try:
        with (
            research_turn(task["run_id"], task["round"], int(task.get("order", 0))),
            research_slots(),
        ):
            result = researcher.run_researcher(task["run_id"], sq, task["round"])
    except BudgetExceeded as exc:
        events.emit(
            task["run_id"],
            "node.finished",
            {"node": "researcher", "sub_question_id": sq["id"], "stopped": exc.reason},
        )
        return {
            "research": {
                sq["id"]: {"status": "stopped", "notes": 0, "sources": 0, "round": task["round"]}
            },
            "partial_reason": exc.reason,
        }
    return {"research": {sq["id"]: result}, "log": [f"researcher:{sq['id']}:{task['round']}"]}


def collect_node(state: ResearchState) -> dict[str, Any]:
    """Join point after the parallel researchers; recount notes per sub-question across rounds."""
    from sqlalchemy import func

    from app.models import Note

    with session_scope() as session:
        counts = dict(
            session.execute(
                select(Note.sub_question_id, func.count(Note.id))
                .where(Note.run_id == uuid.UUID(state["run_id"]))
                .group_by(Note.sub_question_id)
            ).all()
        )
    research = {
        sid: {
            **info,
            "notes": int(counts.get(sid, 0)),
            "status": "done" if counts.get(sid) else info.get("status", "gap"),
        }
        for sid, info in (state.get("research") or {}).items()
    }
    return {"research": research}


def writer_node(state: ResearchState) -> dict[str, Any]:
    events.set_status(state["run_id"], "writing")
    try:
        version = writer.run_writer(
            state["run_id"],
            state["plan_version"],
            state.get("research") or {},
            state.get("feedback"),
        )
    except BudgetExceeded as exc:
        return {"partial_reason": exc.reason}
    return {"report_version": version, "feedback": None, "log": [f"writer:v{version}"]}


def reviewer_node(state: ResearchState) -> dict[str, Any]:
    events.set_status(state["run_id"], "reviewing")
    budgets = _budgets(state["run_id"])
    loops = int(state.get("revision_loops") or 0)
    try:
        result = reviewer.run_reviewer(
            state["run_id"],
            state["plan_version"],
            state["report_version"],
            state.get("research") or {},
            loops,
            int(budgets.get("max_revision_loops", 2)),
            int(budgets.get("min_distinct_domains", 4)),
        )
    except BudgetExceeded as exc:
        return {"partial_reason": exc.reason}
    update_: dict[str, Any] = {"route": result["route"], "log": [f"reviewer:{result['route']}"]}
    if result["route"] == "writer":
        update_.update(feedback=result["feedback"], revision_loops=loops + 1)
    elif result["route"] == "research":
        update_.update(
            targets=result["targets"],
            revision_loops=loops + 1,
            research_round=int(state.get("research_round") or 0) + 1,
        )
    return update_


def report_review_node(state: ResearchState) -> dict[str, Any]:
    run_id = state["run_id"]
    if get_settings().eval_auto_approve:
        decision: dict[str, Any] = {"action": "approve", "by": "eval-auto-approve"}
        _approve(run_id, state["report_version"], None, "eval auto-approve (demo only)")
    else:
        decision = interrupt({"checkpoint": "report", "version": state["report_version"]})
    action = decision.get("action")
    if action == "request_changes":
        events.set_status(run_id, "writing")
        return {
            "feedback": {"comment": decision.get("comment", "")},
            "route": "changes",
            "log": ["changes_requested"],
        }
    if action == "approve":
        return {"route": "approve", "outcome": "approved"}
    return {"route": "reject", "outcome": "rejected"}


def _approve(run_id: str, version: int, user_id: str | None, override: str | None) -> None:
    with session_scope() as session:
        report = session.scalar(
            select(Report).where(Report.run_id == uuid.UUID(run_id), Report.version == version)
        )
        if report is not None and report.status != "approved":
            report.status = "approved"
            report.approved_at = datetime.now(UTC)
            report.approved_by = uuid.UUID(user_id) if user_id else None
            if override and any(c.get("support") == "unsupported" for c in report.claims):
                report.override_reason = override


def finalize_node(state: ResearchState) -> dict[str, Any]:
    run_id = state["run_id"]
    outcome = state.get("outcome") or "approved"
    events.set_status(run_id, outcome)
    events.emit(run_id, "node.finished", {"node": "finalize", "outcome": outcome})
    return {"outcome": outcome}


def partial_node(state: ResearchState) -> dict[str, Any]:
    reason = state.get("partial_reason") or "a budget limit was reached"
    version = writer.run_partial(state["run_id"], state.get("plan_version"), reason)
    events.set_status(state["run_id"], "partial", partial_reason=reason)
    return {"outcome": "partial", "report_version": version}


def cancelled_node(state: ResearchState) -> dict[str, Any]:
    events.set_status(state["run_id"], "cancelled")
    return {"outcome": "cancelled"}


# ---- edges --------------------------------------------------------------------------------------


def fan_out(state: ResearchState) -> list[Send]:
    run_id = state["run_id"]
    wanted = set(state.get("targets") or [])
    round_ = int(state.get("research_round") or 0)
    chosen = [sq for sq in _sub_questions(run_id, state["plan_version"]) if sq["id"] in wanted]
    return [
        Send("researcher", {"run_id": run_id, "sub_question": sq, "round": round_, "order": i})
        for i, sq in enumerate(chosen)
    ]


def after_plan(state: ResearchState) -> Any:
    if state.get("partial_reason"):
        return "partial_report"
    if state.get("outcome") == "cancelled":
        return "cancelled"
    return fan_out(state)


def after_collect(state: ResearchState) -> Literal["partial_report", "writer"]:
    return "partial_report" if state.get("partial_reason") else "writer"


def after_writer(state: ResearchState) -> Literal["partial_report", "reviewer"]:
    return "partial_report" if state.get("partial_reason") else "reviewer"


def after_reviewer(state: ResearchState) -> Any:
    if state.get("partial_reason"):
        return "partial_report"
    route = state.get("route")
    if route == "writer":
        return "writer"
    if route == "research":
        return fan_out(state)
    return "report_review"


def after_report_review(state: ResearchState) -> Literal["writer", "finalize"]:
    return "writer" if state.get("route") == "changes" else "finalize"


def build_graph() -> StateGraph[ResearchState]:
    graph = StateGraph(ResearchState)
    graph.add_node("planner", planner_node)
    graph.add_node("plan_review", plan_review_node)
    graph.add_node("researcher", researcher_node)  # type: ignore[arg-type]
    graph.add_node("collect", collect_node)
    graph.add_node("writer", writer_node)
    graph.add_node("reviewer", reviewer_node)
    graph.add_node("report_review", report_review_node)
    graph.add_node("finalize", finalize_node)
    graph.add_node("partial_report", partial_node)
    graph.add_node("cancelled", cancelled_node)

    graph.add_edge(START, "planner")
    graph.add_edge("planner", "plan_review")
    graph.add_conditional_edges(
        "plan_review", after_plan, ["researcher", "partial_report", "cancelled"]
    )
    graph.add_edge("researcher", "collect")
    graph.add_conditional_edges("collect", after_collect, ["writer", "partial_report"])
    graph.add_conditional_edges("writer", after_writer, ["reviewer", "partial_report"])
    graph.add_conditional_edges(
        "reviewer", after_reviewer, ["writer", "researcher", "report_review", "partial_report"]
    )
    graph.add_conditional_edges("report_review", after_report_review, ["writer", "finalize"])
    graph.add_edge("finalize", END)
    graph.add_edge("partial_report", END)
    graph.add_edge("cancelled", END)
    return graph

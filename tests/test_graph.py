"""M2–M4: the graph end to end with mocked LLM and Tavily – checkpoints, loops, budgets, roles."""

import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AuditEvent, Note, Plan, Report, Run, RunEvent, Source
from tests.conftest import login, run_jobs

TOPIC = "Open-source vector databases for a mid-size SaaS: comparison for 2026"


def start(client: TestClient, headers: dict[str, str], **body: Any) -> str:
    payload = {"topic": TOPIC, "report_type": "comparison", "depth": "standard", **body}
    r = client.post("/runs", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    run_jobs()
    return str(r.json()["id"])


def detail(client: TestClient, run_id: str) -> dict[str, Any]:
    r = client.get(f"/runs/{run_id}")
    assert r.status_code == 200, r.text
    data: dict[str, Any] = r.json()
    return data


def event_types(db: Session, run_id: str) -> list[str]:
    return list(
        db.scalars(
            select(RunEvent.type).where(RunEvent.run_id == uuid.UUID(run_id)).order_by(RunEvent.seq)
        )
    )


def approve_plan(client: TestClient, headers: dict[str, str], run_id: str, **body: Any) -> None:
    r = client.post(
        f"/runs/{run_id}/plan/decision", json={"action": "approve", **body}, headers=headers
    )
    assert r.status_code == 200, r.text
    run_jobs()


def test_full_flow_with_checkpoints_loops_and_versions(client: TestClient, db: Session) -> None:
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)

    # Checkpoint 1: the plan waits for a human; nothing has been searched yet.
    d = detail(client, run_id)
    assert d["status"] == "awaiting_plan_approval"
    assert len(d["plan"]["sub_questions"]) == 5
    assert d["plan"]["estimate"]["sources"] == 25
    assert d["search_calls"] == 0
    assert d["can_approve_plan"] is True

    # Edit the plan (drop one sub-question, rename a heading) and approve.
    plan = d["plan"]
    edits = {
        "sub_questions": plan["sub_questions"][:4],
        "outline": ["Adoption", *plan["outline"][1:]],
    }
    approve_plan(client, h, run_id, edits=edits)

    d = detail(client, run_id)
    assert d["status"] == "awaiting_report_approval", d
    assert d["plan"]["version"] == 2 and d["plan"]["approved_at"]
    types = event_types(db, run_id)
    assert types.count("checkpoint.waiting") == 2
    starts = db.scalar(
        select(func.count())
        .select_from(RunEvent)
        .where(
            RunEvent.run_id == uuid.UUID(run_id),
            RunEvent.type == "node.started",
            RunEvent.payload["node"].as_string() == "researcher",
        )
    )
    assert starts == 4  # one researcher per approved sub-question
    assert {"tool.call", "source.added", "note.added", "report.draft", "review.result"} <= set(
        types
    )

    # The mock writer planted an unsupported claim and an invalid citation in v1: the citation was
    # dropped, the reviewer sent it back, and v2 is clean.
    reports = list(
        db.scalars(
            select(Report).where(Report.run_id == uuid.UUID(run_id)).order_by(Report.version)
        )
    )
    assert len(reports) == 2
    assert reports[0].status == "superseded" and reports[0].review["route"] == "writer"
    assert any(c["support"] == "unsupported" for c in reports[0].claims)
    v2 = reports[1]
    assert v2.review["unsupported"] == 0 and v2.review["route"] == "human"
    assert v2.review["coverage"]["covered"] == 4
    assert v2.review["distinct_domains"] >= 4
    assert "[N" not in v2.markdown and "## Sources" in v2.markdown

    # Every citation in the final report maps to a note of this run.
    nums = set(db.scalars(select(Note.num).where(Note.run_id == uuid.UUID(run_id))))
    assert all(n in nums for c in v2.claims for n in c["notes"])

    # Request changes → v3 with history kept → back to the human.
    r = client.post(
        f"/runs/{run_id}/report/decision",
        json={"action": "request_changes", "comment": "Add a short recommendation."},
        headers=h,
    )
    assert r.status_code == 200, r.text
    run_jobs()
    assert detail(client, run_id)["status"] == "awaiting_report_approval"
    versions = list(db.scalars(select(Report.version).where(Report.run_id == uuid.UUID(run_id))))
    assert sorted(versions) == [1, 2, 3]
    v3 = db.scalar(select(Report).where(Report.run_id == uuid.UUID(run_id), Report.version == 3))
    assert v3 is not None and v3.trigger == "human"

    r = client.post(f"/runs/{run_id}/report/decision", json={"action": "approve"}, headers=h)
    assert r.status_code == 200, r.text
    run_jobs()
    assert detail(client, run_id)["status"] == "approved"
    db.expire_all()
    final = db.scalar(select(Report).where(Report.run_id == uuid.UUID(run_id), Report.version == 3))
    assert final is not None and final.status == "approved" and final.approved_by is not None


def test_cancel_at_plan(client: TestClient, db: Session) -> None:
    h = login(client, db, "analyst")
    run_id = start(client, h)
    r = client.post(f"/runs/{run_id}/plan/decision", json={"action": "cancel"}, headers=h)
    assert r.status_code == 200
    run_jobs()
    assert detail(client, run_id)["status"] == "cancelled"
    assert db.scalar(select(func.count(Source.id))) == 0


def test_analyst_cannot_approve_report(client: TestClient, db: Session) -> None:
    h = login(client, db, "analyst")
    run_id = start(client, h)
    approve_plan(client, h, run_id)
    assert detail(client, run_id)["can_review_report"] is False
    r = client.post(f"/runs/{run_id}/report/decision", json={"action": "approve"}, headers=h)
    assert r.status_code == 403


def test_unsupported_claim_blocks_approval_unless_overridden(
    client: TestClient,
    db: Session,
    set_env,  # type: ignore[no-untyped-def]
) -> None:
    set_env("MAX_REVISION_LOOPS", "0")  # the planted unsupported claim reaches the human
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    approve_plan(client, h, run_id)
    report = db.scalar(select(Report).where(Report.run_id == uuid.UUID(run_id)))
    assert report is not None and report.review["unsupported"] >= 1

    r = client.post(f"/runs/{run_id}/report/decision", json={"action": "approve"}, headers=h)
    assert r.status_code == 409 and "override" in r.json()["detail"]

    r = client.post(
        f"/runs/{run_id}/report/decision",
        json={"action": "approve", "override_reason": "Checked the claim by phone."},
        headers=h,
    )
    assert r.status_code == 200
    audit = db.scalar(select(AuditEvent).where(AuditEvent.action == "override_unsupported"))
    assert audit is not None and audit.detail["reason"] == "Checked the claim by phone."
    run_jobs()
    assert detail(client, run_id)["status"] == "approved"


def test_reject(client: TestClient, db: Session) -> None:
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    approve_plan(client, h, run_id)
    r = client.post(
        f"/runs/{run_id}/report/decision",
        json={"action": "reject", "comment": "Off topic."},
        headers=h,
    )
    assert r.status_code == 200
    run_jobs()
    assert detail(client, run_id)["status"] == "rejected"


def test_cost_budget_ends_run_as_partial(
    client: TestClient,
    db: Session,
    set_env,  # type: ignore[no-untyped-def]
) -> None:
    set_env("MAX_RUN_COST_USD", "0.004")
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    approve_plan(client, h, run_id)
    d = detail(client, run_id)
    assert d["status"] == "partial", d
    assert "cost limit" in d["partial_reason"]
    report = db.scalar(
        select(Report).where(Report.run_id == uuid.UUID(run_id)).order_by(Report.version.desc())
    )
    assert report is not None and report.is_partial
    assert "Partial report" in report.markdown


def test_source_budget_ends_run_as_partial(
    client: TestClient,
    db: Session,
    set_env,  # type: ignore[no-untyped-def]
) -> None:
    set_env("MAX_RUN_SOURCES", "6")
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    approve_plan(client, h, run_id)
    d = detail(client, run_id)
    assert d["status"] == "partial"
    assert "source limit" in d["partial_reason"]
    assert db.scalar(select(func.count(Source.id))) <= 6


def test_time_budget_ends_run_as_partial(
    client: TestClient,
    db: Session,
    set_env,  # type: ignore[no-untyped-def]
) -> None:
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    run = db.get(Run, uuid.UUID(run_id))
    assert run is not None
    run.active_seconds = 21 * 60
    db.commit()
    approve_plan(client, h, run_id)
    d = detail(client, run_id)
    assert d["status"] == "partial" and "time limit" in d["partial_reason"]


def test_source_rules_are_applied(client: TestClient, db: Session) -> None:
    h = login(client, db, "analyst")
    run_id = start(
        client, h, rules={"blocked_domains": ["vectorbench.example"], "recency_months": 12}
    )
    approve_plan(client, h, run_id)
    domains = set(db.scalars(select(Source.domain).where(Source.run_id == uuid.UUID(run_id))))
    assert domains and "vectorbench.example" not in domains
    canon = list(db.scalars(select(Source.canonical_url)))
    assert len(canon) == len(set(canon)) and all("utm_" not in c for c in canon)


def test_plan_edit_validation(client: TestClient, db: Session) -> None:
    h = login(client, db, "analyst")
    run_id = start(client, h)
    r = client.post(
        f"/runs/{run_id}/plan/decision",
        json={"action": "approve", "edits": {"sub_questions": [], "outline": ["A"]}},
        headers=h,
    )
    assert r.status_code == 422
    r = client.put(
        f"/runs/{run_id}/plan",
        headers=h,
        json={
            "sub_questions": [{"question": "What changed in 2026?", "intents": ["changes 2026"]}],
            "outline": ["Changes"],
        },
    )
    assert r.status_code == 200 and r.json()["version"] == 2
    assert db.scalar(select(func.count(Plan.id))) == 2

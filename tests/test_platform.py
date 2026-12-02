"""M1: auth and roles, job queue, run events + SSE replay, health checks, headers, demo guards."""

import threading
import uuid
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app import events, jobs
from app.graph.version import GRAPH_VERSION
from app.models import Job, Run, RunEvent
from tests.conftest import PASSWORD, login, make_user


def _run(db: Session, status: str = "planning", **kw: object) -> Run:
    run = Run(
        topic="Test topic", options={}, budgets={}, graph_version=GRAPH_VERSION, status=status, **kw
    )
    db.add(run)
    db.commit()
    return run


# ---- health and headers -------------------------------------------------------------------------


def test_health_and_ready(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}
    ready = client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["checks"] == {"database": "ok"}


def test_security_headers_and_request_id(client: TestClient) -> None:
    response = client.get("/health", headers={"X-Request-ID": "abc123"})
    assert response.headers["X-Request-ID"] == "abc123"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert "default-src 'none'" in response.headers["Content-Security-Policy"]


# ---- auth ---------------------------------------------------------------------------------------


def test_login_me_logout(client: TestClient, db: Session) -> None:
    headers = login(client, db, "analyst")
    me = client.get("/auth/me").json()
    assert me["user"]["roles"] == ["analyst"]
    assert client.post("/auth/logout", headers=headers).status_code == 204
    assert client.get("/auth/me").status_code == 401


def test_wrong_password_and_rate_limit(client: TestClient, db: Session) -> None:
    make_user(db, "a@example.com", ["analyst"])
    for _ in range(5):
        r = client.post("/auth/login", json={"email": "a@example.com", "password": "nope"})
        assert r.status_code == 401
    r = client.post("/auth/login", json={"email": "a@example.com", "password": PASSWORD})
    assert r.status_code == 429


def test_csrf_required_on_state_changes(client: TestClient, db: Session) -> None:
    login(client, db, "analyst")
    r = client.post("/runs", json={"topic": "A research topic"})
    assert r.status_code == 403


def test_roles_enforced(client: TestClient, db: Session) -> None:
    headers = login(client, db, "reviewer")
    r = client.post("/runs", json={"topic": "A research topic"}, headers=headers)
    assert r.status_code == 403
    assert "analyst" in r.json()["detail"]
    assert client.get("/users").status_code == 403


def test_admin_holds_every_role(client: TestClient, db: Session) -> None:
    headers = login(client, db, "admin")
    r = client.post(
        "/users",
        json={"email": "new@example.com", "password": "long-enough-pass", "roles": ["reviewer"]},
        headers=headers,
    )
    assert r.status_code == 201
    assert [u["email"] for u in client.get("/users").json()][-1] == "new@example.com"


# ---- job queue ----------------------------------------------------------------------------------


def test_enqueue_is_idempotent_and_claim_skips_locked(db: Session) -> None:
    jobs.enqueue(db, "run_graph", {"run_id": "x"}, "k1")
    jobs.enqueue(db, "run_graph", {"run_id": "x"}, "k1")
    db.commit()
    assert len(db.scalars(select(Job)).all()) == 1
    first = jobs.claim(db, "w1")
    assert first is not None
    from app.db import get_sessionmaker

    with get_sessionmaker()() as other:
        assert jobs.claim(other, "w2") is None


def test_fail_backoff_then_dead(db: Session) -> None:
    jobs.enqueue(db, "run_graph", {}, "k2", max_attempts=2)
    db.commit()
    job = jobs.claim(db, "w")
    assert job is not None
    assert jobs.fail(db, job.id, "boom") is False
    refreshed = db.get(Job, job.id)
    assert refreshed is not None and refreshed.status == "queued"
    assert refreshed.run_after > datetime.now(UTC)
    db.execute(update(Job).values(run_after=datetime.now(UTC) - timedelta(seconds=1)))
    db.commit()
    job = jobs.claim(db, "w")
    assert job is not None
    assert jobs.fail(db, job.id, "boom again") is True
    db.expire_all()
    dead = db.get(Job, job.id)
    assert dead is not None and dead.status == "dead"


def test_expired_lease_is_reclaimed_and_heartbeat_extends(db: Session) -> None:
    jobs.enqueue(db, "run_graph", {}, "k3")
    db.commit()
    job = jobs.claim(db, "dead-worker")
    assert job is not None
    assert jobs.claim(db, "w2") is None  # lease still valid
    assert jobs.heartbeat(db, job.id, "dead-worker") is True
    db.execute(update(Job).values(locked_at=datetime.now(UTC) - timedelta(hours=1)))
    db.commit()
    again = jobs.claim(db, "w2")
    assert again is not None and again.attempts == 2
    assert jobs.heartbeat(db, job.id, "dead-worker") is False  # no longer ours


def test_unknown_job_kind_is_dead_letter(db: Session) -> None:
    from tests.conftest import run_jobs

    jobs.enqueue(db, "nope", {}, "k4")
    db.commit()
    run_jobs()
    db.expire_all()
    assert db.scalars(select(Job)).one().status == "dead"


# ---- events -------------------------------------------------------------------------------------


def test_event_seq_is_unique_under_concurrency(db: Session) -> None:
    run = _run(db)

    def burst() -> None:
        for _ in range(20):
            events.emit(run.id, "note.added", {"n": 1})

    threads = [threading.Thread(target=burst) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    seqs = [e.seq for e in db.scalars(select(RunEvent).where(RunEvent.run_id == run.id))]
    assert sorted(seqs) == list(range(1, 81))


def test_sse_replays_after_last_event_id(client: TestClient, db: Session) -> None:
    login(client, db, "analyst")
    run = _run(db, status="approved")
    for i in range(5):
        events.emit(run.id, "node.started", {"i": i})
    body = client.get(f"/runs/{run.id}/events").text
    assert body.count("event: node.started") == 5
    assert "event: end" in body
    replay = client.get(f"/runs/{run.id}/events", headers={"Last-Event-ID": "3"}).text
    assert replay.count("event: node.started") == 2
    assert "id: 4\n" in replay and "id: 5\n" in replay
    listed = client.get(f"/runs/{run.id}/events.json", params={"after": 1}).json()
    assert [e["seq"] for e in listed] == [2, 3, 4, 5]


def test_events_require_sign_in(client: TestClient, db: Session) -> None:
    run = _run(db)
    assert client.get(f"/runs/{run.id}/events").status_code == 401
    assert client.get(f"/runs/{uuid.uuid4()}").status_code == 401


# ---- demo guards and retention ------------------------------------------------------------------


def test_demo_limits(client: TestClient, db: Session, set_env) -> None:  # type: ignore[no-untyped-def]
    set_env("DEMO_MODE", "true")
    set_env("DEMO_DAILY_RUNS", "1")
    headers = login(client, db, "analyst")
    deep = client.post(
        "/runs", json={"topic": "A research topic", "depth": "deep"}, headers=headers
    )
    assert deep.status_code == 403
    ok = client.post("/runs", json={"topic": "A research topic"}, headers=headers)
    assert ok.status_code == 201
    again = client.post("/runs", json={"topic": "Another topic"}, headers=headers)
    assert again.status_code == 429


def test_retention_purge_keeps_examples(db: Session, set_env) -> None:  # type: ignore[no-untyped-def]
    from app import demo

    set_env("RUN_RETENTION_DAYS", "30")
    old = datetime.now(UTC) - timedelta(days=31)
    expired = _run(db, created_at=old)
    example = _run(db, created_at=old, is_example=True)
    fresh = _run(db)
    events.emit(expired.id, "node.started", {})
    assert demo.purge_expired(db) == 1
    remaining = {r.id for r in db.scalars(select(Run))}
    assert remaining == {example.id, fresh.id}
    assert db.scalars(select(RunEvent).where(RunEvent.run_id == expired.id)).first() is None


def test_eval_auto_approve_needs_demo_mode(set_env) -> None:  # type: ignore[no-untyped-def]
    import pytest

    from app.config import get_settings

    set_env("EVAL_AUTO_APPROVE", "true")
    with pytest.raises(ValueError, match="DEMO_MODE"):
        get_settings()

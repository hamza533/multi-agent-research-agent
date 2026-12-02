"""Durability (SPEC 9): kill the worker process during research, restart, and the run resumes
from the last checkpoint without repeating sub-questions that had already finished."""

import os
import signal
import subprocess
import sys
import time
import uuid
from collections import Counter

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Note, Run, RunEvent
from tests.conftest import ROOT, TEST_DB, login, run_jobs
from tests.test_graph import approve_plan, start

LEASE = "3"


def _researcher_events(db: Session, run_id: str, type_: str) -> Counter[str]:
    db.expire_all()
    rows = db.scalars(
        select(RunEvent).where(RunEvent.run_id == uuid.UUID(run_id), RunEvent.type == type_)
    )
    return Counter(
        e.payload["sub_question_id"] for e in rows if e.payload.get("node") == "researcher"
    )


def test_killed_worker_resumes_from_checkpoint(
    client: TestClient,
    db: Session,
    set_env,  # type: ignore[no-untyped-def]
) -> None:
    set_env("JOB_LEASE_SECONDS", LEASE)
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)  # planner runs in-process; the run waits at checkpoint 1

    # Approve the plan but leave the job for a separate worker process with slow (mock) search.
    r = client.post(f"/runs/{run_id}/plan/decision", json={"action": "approve"}, headers=h)
    assert r.status_code == 200
    env = {
        **os.environ,
        "DATABASE_URL": TEST_DB,
        "MOCK_SEARCH_DELAY_SECONDS": "1.0",
        "RESEARCH_CONCURRENCY": "2",
        "JOB_LEASE_SECONDS": LEASE,
        "JOB_HEARTBEAT_SECONDS": "1",
        "JOB_POLL_SECONDS": "0.1",
    }
    worker = subprocess.Popen(
        [sys.executable, "-m", "app.worker"],
        cwd=ROOT,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            if sum(_researcher_events(db, run_id, "node.finished").values()) >= 2:
                break
            time.sleep(0.2)
        # A researcher emits "finished" just before LangGraph saves its result to the checkpoint;
        # give the save a moment (the next researchers need >2 s of mock search) before killing.
        time.sleep(0.5)
        finished_before = set(_researcher_events(db, run_id, "node.finished"))
        assert len(finished_before) >= 2, "research never got going in the worker process"
        assert len(finished_before) < 5, "research finished before the kill; slow it down"
        worker.send_signal(signal.SIGKILL)  # a crash: no graceful shutdown, no job release
        worker.wait(10)
    finally:
        if worker.poll() is None:
            worker.kill()

    db.expire_all()
    run = db.get(Run, uuid.UUID(run_id))
    assert run is not None and run.status == "researching"

    time.sleep(float(LEASE) + 0.5)  # the dead worker's lease expires
    run_jobs()  # "restart": a new worker reclaims the job and continues from the checkpoint

    db.expire_all()
    run = db.get(Run, uuid.UUID(run_id))
    assert run is not None and run.status == "awaiting_report_approval", run.status

    started = _researcher_events(db, run_id, "node.started")
    finished = _researcher_events(db, run_id, "node.finished")
    for sq in finished_before:
        assert started[sq] == 1, f"{sq} finished before the crash but was researched again"
    assert set(finished) == {f"sq{i}" for i in range(1, 6)}
    types = list(db.scalars(select(RunEvent.type).where(RunEvent.run_id == uuid.UUID(run_id))))
    assert "run.resumed" in types

    # Half-written results of the interrupted researchers were replaced, not duplicated.
    rows = db.execute(
        select(Note.num, Note.source_id, Note.quote).where(Note.run_id == uuid.UUID(run_id))
    ).all()
    assert len({r.num for r in rows}) == len(rows)
    assert len({(r.source_id, r.quote) for r in rows}) == len(rows)

    # And the run can still be finished by a human.
    r = client.post(f"/runs/{run_id}/report/decision", json={"action": "approve"}, headers=h)
    assert r.status_code == 200
    run_jobs()
    db.expire_all()
    assert db.get(Run, uuid.UUID(run_id)).status == "approved"  # type: ignore[union-attr]


def test_resume_after_exception_mid_research(
    client: TestClient,
    db: Session,
    monkeypatch,  # type: ignore[no-untyped-def]
) -> None:
    """A transient failure in one researcher is retried by the job queue; finished siblings
    are not repeated."""
    from app.agents import researcher

    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    real = researcher.run_researcher
    calls: Counter[str] = Counter()

    def flaky(run_id_: str, sq: dict, round_: int) -> dict:  # type: ignore[type-arg]
        calls[sq["id"]] += 1
        if sq["id"] == "sq3" and calls["sq3"] == 1:
            raise RuntimeError("simulated network failure")
        return real(run_id_, sq, round_)

    monkeypatch.setattr(researcher, "run_researcher", flaky)
    approve_plan(client, h, run_id)  # first attempt fails on sq3 → job retried with backoff
    from sqlalchemy import update

    from app.models import Job

    db.execute(update(Job).where(Job.status == "queued").values(run_after=Job.created_at))
    db.commit()
    run_jobs()
    db.expire_all()
    run = db.get(Run, uuid.UUID(run_id))
    assert run is not None and run.status == "awaiting_report_approval"
    assert calls["sq3"] == 2
    assert all(calls[f"sq{i}"] == 1 for i in (1, 2, 4, 5))

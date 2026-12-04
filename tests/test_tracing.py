"""Tracing (SPEC 3.10): one Langfuse trace per run with agent, tool and LLM spans and tokens.

Langfuse itself is replaced by a recorder, so the test checks what the app sends without a key.
"""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import tracing
from app.models import Run
from tests.conftest import login
from tests.test_graph import approve_plan, start


class Recorder:
    def __init__(self) -> None:
        self.observations: list[dict[str, Any]] = []

    @contextmanager
    def start_as_current_observation(self, **kwargs: Any) -> Iterator[Any]:
        record = dict(kwargs)
        self.observations.append(record)

        class Span:
            def update(self, **more: Any) -> None:
                record.update(more)

        yield Span()

    def get_trace_url(self, trace_id: str) -> str:
        return f"https://cloud.langfuse.com/project/p1/traces/{trace_id}"

    def flush(self) -> None:
        return None


@pytest.fixture
def recorder(monkeypatch: pytest.MonkeyPatch) -> Recorder:
    rec = Recorder()
    monkeypatch.setattr(tracing, "client", lambda: rec)
    tracing._project_url_prefix.cache_clear()
    yield rec
    tracing._project_url_prefix.cache_clear()


def test_run_is_one_trace_with_agent_tool_and_llm_spans(
    client: TestClient, db: Session, recorder: Recorder
) -> None:
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    approve_plan(client, h, run_id)

    run = db.get(Run, uuid.UUID(run_id))
    assert run is not None and run.langfuse_trace_id
    trace_ids = {o["trace_context"]["trace_id"] for o in recorder.observations}
    assert trace_ids == {run.langfuse_trace_id}  # every job of the run adds to one trace

    by_type: dict[str, list[dict[str, Any]]] = {}
    for o in recorder.observations:
        by_type.setdefault(o["as_type"], []).append(o)
    agents = {o["name"] for o in by_type["agent"]}
    assert {"planner", "writer", "reviewer", "research-run"} <= agents
    assert {f"researcher:sq{i}" for i in range(1, 6)} <= agents
    tools = {o["name"] for o in by_type["tool"]}
    assert tools == {"tavily.search", "tavily.extract"}
    generations = by_type["generation"]
    assert len(generations) == run.llm_calls
    assert all(g["usage_details"]["input"] > 0 for g in generations)
    assert all("total" in g["cost_details"] for g in generations)

    detail = client.get(f"/runs/{run_id}").json()
    assert detail["trace_url"] == (
        f"https://cloud.langfuse.com/project/p1/traces/{run.langfuse_trace_id}"
    )


def test_tracing_off_without_keys(client: TestClient, db: Session) -> None:
    h = login(client, db, "analyst")
    run_id = start(client, h)
    assert client.get(f"/runs/{run_id}").json()["trace_url"] is None
    assert tracing.trace_id_for(run_id) == tracing.trace_id_for(run_id)  # deterministic

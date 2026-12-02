"""Langfuse tracing: one trace per run, with agent, tool and LLM spans.

- The trace ID is derived from the run ID (`Langfuse.create_trace_id(seed=run_id)`), so every job
  that works on a run (start, resume after each checkpoint, crash recovery) adds spans to the same
  trace, and the API can link to it without asking Langfuse.
- Agents (`agent_span`) and tools (`tool_span`) are explicit observations; LLM generations come
  from the LangChain callback handler created inside the current span (`llm_callbacks`), so they
  nest under their agent with model, tokens and cost.
- Off unless LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set: every helper is then a no-op.
"""

import logging
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from functools import lru_cache
from typing import Any

from app.config import get_settings

log = logging.getLogger(__name__)


def trace_id_for(run_id: uuid.UUID | str) -> str:
    from langfuse import Langfuse

    return Langfuse.create_trace_id(seed=str(run_id))


@lru_cache
def client() -> Any:
    settings = get_settings()
    if not settings.tracing_enabled:
        return None
    from langfuse import Langfuse

    return Langfuse(
        public_key=settings.langfuse_public_key,
        secret_key=settings.langfuse_secret_key,
        host=settings.langfuse_host,
        environment="demo" if settings.demo_mode else "development",
    )


@lru_cache(maxsize=1)
def _project_url_prefix() -> str | None:
    lf = client()
    if lf is None:
        return None
    try:
        url = lf.get_trace_url(trace_id="0" * 32)
    except Exception:
        log.warning("could not resolve the Langfuse project URL")
        return None
    return url.rsplit("/", 1)[0] if url else None


def trace_url(trace_id: str | None) -> str | None:
    if not trace_id:
        return None
    prefix = _project_url_prefix()
    return f"{prefix}/{trace_id}" if prefix else None


class _NoSpan:
    def update(self, **_: Any) -> None:
        return None


@contextmanager
def _observation(
    run_id: str, name: str, as_type: str, input: Any = None, metadata: Any = None
) -> Iterator[Any]:
    lf = client()
    if lf is None:
        yield _NoSpan()
        return
    from langfuse import propagate_attributes

    with (
        lf.start_as_current_observation(
            trace_context={"trace_id": trace_id_for(run_id)},
            name=name,
            as_type=as_type,
            input=input,
            metadata=metadata,
        ) as span,
        propagate_attributes(session_id=run_id, trace_name="research-run"),
    ):
        yield span


@contextmanager
def agent_span(run_id: str, name: str, input: Any = None) -> Iterator[Any]:
    with _observation(run_id, name, "agent", input=input) as span:
        yield span


@contextmanager
def tool_span(run_id: str, name: str, input: Any = None) -> Iterator[Any]:
    with _observation(run_id, name, "tool", input=input) as span:
        yield span


def llm_callbacks() -> list[Any]:
    """LangChain callbacks for one LLM call, nested under the current agent span."""
    if client() is None:
        return []
    from langfuse.langchain import CallbackHandler

    return [CallbackHandler()]


def flush() -> None:
    lf = client()
    if lf is not None:
        try:
            lf.flush()
        except Exception:
            log.warning("langfuse flush failed")

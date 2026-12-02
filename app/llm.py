"""The only module that talks to an LLM. Swapping Gemini for OpenAI/Azure OpenAI changes only
this file (`_gemini_call`).

`structured()` is the one entry point: it checks the run's budget, waits for a slot in the global
rate limiter, calls the model with a Pydantic response schema (Gemini structured output through
LangChain's `ChatGoogleGenerativeAI.with_structured_output`), retries 429/5xx with backoff, records
tokens and cost, and returns a validated model instance. A malformed answer is retried once and
then raises `LLMError`; nothing unvalidated reaches the database.

`LLM_PROVIDER=mock` returns deterministic answers from app/mocks.py (tests, CI, e2e, keyless demo).
"""

import logging
import random
import time
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

from app import budget, ratelimit, tracing
from app.config import get_settings

log = logging.getLogger(__name__)

M = TypeVar("M", bound=BaseModel)

RETRYABLE = (
    "429",
    "resource_exhausted",
    "rate limit",
    "500",
    "502",
    "503",
    "504",
    "unavailable",
    "deadline",
    "timeout",
    "overloaded",
)


class LLMError(Exception):
    pass


class PermanentLLMError(LLMError):
    """Bad key, unknown model or rejected request: retrying cannot help."""


def _is_retryable(exc: Exception) -> bool:
    text = f"{type(exc).__name__} {exc}".lower()
    return any(marker in text for marker in RETRYABLE)


def _is_permanent(exc: Exception) -> bool:
    text = f"{exc}".lower()
    return any(
        m in text
        for m in (
            "401",
            "403",
            "api key not valid",
            "permission_denied",
            "404",
            "not found for api version",
            "invalid_argument",
        )
    )


def _gemini_call(schema: type[M], system: str, prompt: str) -> tuple[M, int, int]:
    from langchain_google_genai import ChatGoogleGenerativeAI

    settings = get_settings()
    if not settings.gemini_api_key:
        raise PermanentLLMError("GEMINI_API_KEY is not set (or use LLM_PROVIDER=mock).")
    model = ChatGoogleGenerativeAI(
        model=settings.llm_model,
        google_api_key=settings.gemini_api_key,
        temperature=0.2,
        max_retries=0,  # retries are ours, so the rate limiter sees each attempt
        timeout=settings.llm_timeout_seconds,
    )
    runnable = model.with_structured_output(schema, method="json_schema", include_raw=True)
    result: Any = runnable.invoke(
        [("system", system), ("human", prompt)],
        config={"callbacks": tracing.llm_callbacks(), "run_name": schema.__name__},
    )
    raw = result.get("raw")
    usage = getattr(raw, "usage_metadata", None) or {}
    parsed = result.get("parsed")
    if parsed is None:
        raise ValueError(f"unparseable {schema.__name__}: {result.get('parsing_error')}"[:300])
    return parsed, int(usage.get("input_tokens", 0)), int(usage.get("output_tokens", 0))


def structured(
    schema: type[M],
    *,
    agent: str,
    run_id: str | None,
    system: str,
    prompt: str,
    mock: dict[str, Any] | None = None,
    attempts: int = 5,
) -> M:
    settings = get_settings()
    if run_id:
        budget.check(run_id)
    malformed = 0
    for attempt in range(1, attempts + 1):
        ratelimit.acquire("llm", settings.llm_max_rpm)
        started = time.monotonic()
        try:
            if settings.llm_provider == "mock":
                from app import mocks

                value, tokens_in, tokens_out = mocks.respond(schema, agent, prompt, mock or {})
            else:
                value, tokens_in, tokens_out = _gemini_call(schema, system, prompt)
        except (ValidationError, ValueError) as exc:
            malformed += 1
            log.warning("llm malformed answer", extra={"agent": agent, "error": type(exc).__name__})
            if malformed >= 2:
                raise LLMError(f"{agent}: the model returned an invalid answer twice") from exc
            continue
        except Exception as exc:
            if _is_permanent(exc) and not _is_retryable(exc):
                raise PermanentLLMError(f"{agent}: {type(exc).__name__}: {exc}"[:500]) from exc
            if not _is_retryable(exc) or attempt == attempts:
                raise LLMError(f"{agent}: {type(exc).__name__}: {exc}"[:500]) from exc
            # Free-tier 429s clear within a minute; back off generously with jitter.
            delay = min(60.0, 8.0 * 2 ** (attempt - 1)) * random.uniform(0.7, 1.3)  # noqa: S311
            log.info(
                "llm retry", extra={"agent": agent, "attempt": attempt, "delay_s": round(delay)}
            )
            time.sleep(delay)
            continue
        latency_ms = int((time.monotonic() - started) * 1000)
        model_name = "mock" if settings.llm_provider == "mock" else settings.llm_model
        budget.record_llm(run_id, agent, model_name, tokens_in, tokens_out, latency_ms)
        return value
    raise LLMError(f"{agent}: no valid answer after {attempts} attempts")

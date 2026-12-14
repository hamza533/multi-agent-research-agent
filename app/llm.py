"""The only module that talks to an LLM. Swapping Gemini for OpenAI/Azure OpenAI changes only
this file (`_gemini_call`).

`structured()` is the one entry point: it checks the run's budget, waits for a slot in the global
rate limiter, calls the model with a Pydantic response schema (Gemini structured output through
LangChain's `ChatGoogleGenerativeAI.with_structured_output`), retries 429/5xx with backoff, records
tokens and cost, and returns a validated model instance. A malformed answer is retried once and
then raises `LLMError`; nothing unvalidated reaches the database.

`LLM_PROVIDER=mock` returns deterministic answers from app/mocks.py (tests, CI, e2e, keyless demo).
"""

import hashlib
import json
import logging
import os
import random
import time
from pathlib import Path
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
    # Dropped or reset connections (seen in practice mid-response from the Gemini API).
    "remoteprotocolerror",
    "connecterror",
    "readerror",
    "connection reset",
    "peer closed connection",
)


class LLMError(Exception):
    pass


class PermanentLLMError(LLMError):
    """Bad key, unknown model or rejected request: retrying cannot help."""

    permanent = True  # the job queue dead-letters the job instead of retrying it


class QuotaExhausted(PermanentLLMError):
    """The provider's daily quota is used up; retrying today cannot help."""


def _is_daily_quota(exc: Exception) -> bool:
    text = f"{exc}".lower()
    return "resource_exhausted" in text and ("perday" in text or "per day" in text)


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
        max_retries=0,  # retries are ours, so the rate limiter sees each attempt
        timeout=settings.llm_timeout_seconds,
    )
    runnable = model.with_structured_output(schema, method="json_schema", include_raw=True)
    result: Any = runnable.invoke(
        [("system", system), ("human", prompt)], config={"run_name": schema.__name__}
    )
    raw = result.get("raw")
    usage = getattr(raw, "usage_metadata", None) or {}
    parsed = result.get("parsed")
    if parsed is None:
        raise ValueError(f"unparseable {schema.__name__}: {result.get('parsing_error')}"[:300])
    return parsed, int(usage.get("input_tokens", 0)), int(usage.get("output_tokens", 0))


USED_CACHE: set[Path] = set()  # cache files read or written in this process (eval pruning)
LIVE_CALLS = [0]  # provider calls made because the eval cache had no answer


def _cache_path(schema: type[M], agent: str, system: str, prompt: str) -> Path | None:
    directory = os.environ.get("EVAL_CACHE_DIR")
    if not directory:
        return None
    key = hashlib.sha256(
        json.dumps([get_settings().llm_model, schema.__name__, agent, system, prompt]).encode()
    ).hexdigest()
    return Path(directory) / "llm" / f"{key}.json"


def _cache_read(schema: type[M], agent: str, system: str, prompt: str) -> tuple[M, int, int] | None:
    path = _cache_path(schema, agent, system, prompt)
    if path is None or not path.exists():
        return None
    USED_CACHE.add(path)
    data = json.loads(path.read_text(encoding="utf-8"))
    return schema.model_validate(data["value"]), data["tokens_in"], data["tokens_out"]


def _debug_prompt(path: Path, agent: str, prompt: str, kind: str) -> None:
    """Keep the prompt text next to the cache (git-ignored eval/cache-debug/) so a replay miss can
    be diffed against the prompt that was recorded."""
    debug = path.parent.parent.parent / "cache-debug"
    debug.mkdir(parents=True, exist_ok=True)
    (debug / f"{kind}-{agent}-{path.stem[:16]}.txt").write_text(prompt, encoding="utf-8")


def cached_call(
    schema: type[M], agent: str, system: str, prompt: str, call: Any
) -> tuple[M, int, int]:
    """With EVAL_CACHE_DIR set (make eval), answers are stored by a hash of the request and replayed
    on later runs, so the committed results reproduce without spending credits."""
    path = _cache_path(schema, agent, system, prompt)
    if path is None:
        result: tuple[M, int, int] = call()
        return result
    hit = _cache_read(schema, agent, system, prompt)
    if hit is not None:
        return hit
    _debug_prompt(path, agent, prompt, "miss")
    LIVE_CALLS[0] += 1
    value, tokens_in, tokens_out = call()
    _debug_prompt(path, agent, prompt, "saved")
    USED_CACHE.add(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"value": value.model_dump(), "tokens_in": tokens_in, "tokens_out": tokens_out}),
        encoding="utf-8",
    )
    return value, tokens_in, tokens_out


def _call_once(
    schema: type[M], agent: str, system: str, prompt: str, mock: dict[str, Any]
) -> tuple[M, int, int]:
    if get_settings().llm_provider == "mock":
        from app import mocks

        return cached_call(
            schema, agent, system, prompt, lambda: mocks.respond(schema, agent, prompt, mock)
        )
    return cached_call(schema, agent, system, prompt, lambda: _gemini_call(schema, system, prompt))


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
    model_name = "mock" if settings.llm_provider == "mock" else settings.llm_model
    hit = _cache_read(schema, agent, system, prompt)
    if hit is not None:  # replayed answer (make eval): no provider call, so no rate-limit wait
        value, tokens_in, tokens_out = hit
        budget.record_llm(run_id, agent, model_name, tokens_in, tokens_out, 0)
        return value
    malformed = 0
    for attempt in range(1, attempts + 1):
        ratelimit.acquire("llm", settings.llm_max_rpm)
        started = time.monotonic()
        with tracing.generation_span(
            run_id, f"{agent}.{schema.__name__}", model_name, prompt
        ) as span:
            try:
                value, tokens_in, tokens_out = _call_once(schema, agent, system, prompt, mock or {})
            except (ValidationError, ValueError) as exc:
                span.update(level="ERROR", status_message=f"invalid answer: {type(exc).__name__}")
                malformed += 1
                log.warning("llm malformed answer", extra={"agent": agent})
                if malformed >= 2:
                    raise LLMError(f"{agent}: the model returned an invalid answer twice") from exc
                continue
            except Exception as exc:
                span.update(level="ERROR", status_message=type(exc).__name__)
                if _is_daily_quota(exc):
                    raise QuotaExhausted(
                        f"{agent}: the LLM provider's daily quota for {model_name} is used up "
                        "(free tier). Try again after it resets, or use a paid key."
                    ) from exc
                if _is_permanent(exc) and not _is_retryable(exc):
                    raise PermanentLLMError(f"{agent}: {type(exc).__name__}: {exc}"[:500]) from exc
                if not _is_retryable(exc) or attempt == attempts:
                    raise LLMError(f"{agent}: {type(exc).__name__}: {exc}"[:500]) from exc
                # Free-tier 429s clear within a minute; back off generously with jitter.
                delay = min(60.0, 8.0 * 2 ** (attempt - 1)) * random.uniform(0.7, 1.3)  # noqa: S311
                log.info("llm retry", extra={"agent": agent, "attempt": attempt})
                time.sleep(delay)
                continue
            latency_ms = int((time.monotonic() - started) * 1000)
            cost = budget.record_llm(run_id, agent, model_name, tokens_in, tokens_out, latency_ms)
            span.update(
                output=value.model_dump(),
                usage_details={"input": tokens_in, "output": tokens_out},
                cost_details={"total": float(cost)},
            )
            return value
    raise LLMError(f"{agent}: no valid answer after {attempts} attempts")

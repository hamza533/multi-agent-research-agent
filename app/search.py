"""Web research tools: Tavily search + extract (or deterministic mocks), and source handling.

- Every call has a timeout and is retried with exponential backoff and jitter; a call that keeps
  failing raises `ToolFailed`, and the researcher skips that query or source (SPEC 7).
- Sources are filtered by the run's rules, de-duplicated by canonical URL and scored for quality
  (domain reputation, recency, relevance).
"""

import hashlib
import json
import logging
import os
import random
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, TypeVar
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from app.config import get_settings

log = logging.getLogger(__name__)

T = TypeVar("T")

MAX_PAGE_CHARS = 12_000  # prompts see the first 6,000 (app/untrusted.py); keep a margin
SEARCH_CREDITS = 1.0  # basic search
EXTRACT_CREDITS_PER_5 = 1.0  # basic extract: 1 credit per 5 successful URLs


class ToolFailed(Exception):
    pass


@dataclass
class Hit:
    url: str
    title: str
    snippet: str
    score: float
    published_at: datetime | None


@dataclass
class Page:
    url: str
    text: str


# ---- canonical URLs, domains, scoring -----------------------------------------------------------

_TRACKING = re.compile(r"^(utm_|fbclid$|gclid$|mc_|ref$|ref_src$|igshid$|si$)")


def canonical_url(url: str) -> str:
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").lower().removeprefix("www.")
    if parts.port and parts.port not in (80, 443):
        host = f"{host}:{parts.port}"
    query = urlencode(
        sorted((k, v) for k, v in parse_qsl(parts.query) if not _TRACKING.match(k.lower()))
    )
    path = re.sub(r"/{2,}", "/", parts.path).rstrip("/") or "/"
    return urlunsplit(("https", host, path, query, ""))


def domain_of(url: str) -> str:
    return (urlsplit(url).hostname or "").lower().removeprefix("www.")


def _matches(domain: str, rule: str) -> bool:
    return domain == rule or domain.endswith("." + rule)


HIGH = (
    ".gov",
    ".gov.uk",
    ".edu",
    ".ac.uk",
    ".int",
    "europa.eu",
    "oecd.org",
    "who.int",
    "worldbank.org",
    "imf.org",
    "arxiv.org",
    "nature.com",
    "science.org",
    "acm.org",
    "ieee.org",
    "nist.gov",
    "github.com",
    "postgresql.org",
    "apache.org",
    "cncf.io",
    "reuters.com",
    "ft.com",
    "economist.com",
    "nytimes.com",
    "bbc.co.uk",
    "mckinsey.com",
    "gartner.com",
)
LOW = (
    "pinterest.",
    "quora.com",
    "facebook.com",
    "instagram.com",
    "tiktok.com",
    "x.com",
    "twitter.com",
    "answers.",
    "slideshare.net",
    "scribd.com",
    "coursehero.com",
)
MEDIUM_LOW = ("reddit.com", "medium.com", "substack.com", "linkedin.com", "dev.to", "blogspot.")


def reputation(domain: str) -> float:
    if any(domain.endswith(h) or domain == h.lstrip(".") for h in HIGH):
        return 1.0
    if any(m in domain for m in LOW):
        return 0.15
    if any(m in domain for m in MEDIUM_LOW):
        return 0.45
    if domain.startswith(("docs.", "developer.", "learn.")):
        return 0.85
    return 0.65


def reference_now() -> datetime:
    """'Now' for recency scoring and filters. EVAL_REFERENCE_DATE (set by `make eval`) freezes it,
    so cached search results are ranked the same way on every re-run."""
    fixed = os.environ.get("EVAL_REFERENCE_DATE")
    if fixed:
        return datetime.fromisoformat(fixed).replace(tzinfo=UTC)
    return datetime.now(UTC)


def recency(published_at: datetime | None, recency_months: int | None) -> float:
    if published_at is None:
        return 0.5
    age_days = max(0.0, (reference_now() - published_at).total_seconds() / 86400)
    horizon = (recency_months or 24) * 30.4
    return max(0.0, 1.0 - age_days / max(horizon, 30.0))


def quality(hit: Hit, recency_months: int | None) -> float:
    rel = max(0.0, min(1.0, hit.score))
    score = (
        0.45 * rel
        + 0.35 * reputation(domain_of(hit.url))
        + 0.20 * recency(hit.published_at, recency_months)
    )
    return round(score, 3)


def passes_rules(hit: Hit, rules: dict[str, Any]) -> bool:
    domain = domain_of(hit.url)
    if not domain or not hit.url.startswith(("http://", "https://")):
        return False
    allowed = rules.get("allowed_domains") or []
    if allowed and not any(_matches(domain, a) for a in allowed):
        return False
    if any(_matches(domain, b) for b in rules.get("blocked_domains") or []):
        return False
    months = rules.get("recency_months")
    if months and hit.published_at is not None:
        age_days = (reference_now() - hit.published_at).days
        if age_days > months * 31:
            return False
    return not hit.url.lower().endswith((".pdf", ".zip", ".mp4"))


def parse_date(value: Any) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    for fmt in ("%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%d", "%a, %d %b %Y %H:%M:%S %Z"):
        try:
            parsed = datetime.strptime(value.replace("Z", "+0000"), fmt)
        except ValueError:
            continue
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    return None


# ---- calls with retries -------------------------------------------------------------------------


def with_retry(call: Callable[[], T], what: str, attempts: int = 3, base: float = 1.5) -> T:
    for attempt in range(1, attempts + 1):
        try:
            return call()
        except Exception as exc:
            text = str(exc).lower()
            permanent = any(s in text for s in ("401", "403", "invalid api key", "unauthorized"))
            if permanent or attempt == attempts:
                raise ToolFailed(f"{what} failed: {type(exc).__name__}") from exc
            delay = base * 2 ** (attempt - 1) * random.uniform(0.6, 1.2)  # noqa: S311
            log.info(
                "tool retry", extra={"tool": what, "attempt": attempt, "error": type(exc).__name__}
            )
            time.sleep(delay)
    raise ToolFailed(what)  # pragma: no cover


USED_CACHE: set[Path] = set()  # cache files read or written in this process (eval pruning)
LIVE_CALLS = [0]  # Tavily calls made because the eval cache had no answer


def _cached(kind: str, request: Any, call: Callable[[], Any]) -> Any:
    """With EVAL_CACHE_DIR set (make eval), Tavily responses are stored by a hash of the request
    and replayed later, so committed results reproduce without spending credits."""
    directory = os.environ.get("EVAL_CACHE_DIR")
    if not directory:
        return call()
    key = hashlib.sha256(json.dumps([kind, request], sort_keys=True).encode()).hexdigest()
    path = Path(directory) / "tavily" / f"{key}.json"
    USED_CACHE.add(path)
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    result = call()
    LIVE_CALLS[0] += 1
    if kind == "extract" and isinstance(result, dict):  # keep the committed cache small
        result = {
            "results": [
                {
                    "url": r.get("url"),
                    "raw_content": str(r.get("raw_content") or "")[:MAX_PAGE_CHARS],
                }
                for r in result.get("results", [])
            ]
        }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, default=str), encoding="utf-8")
    return result


def _client() -> Any:
    from tavily import TavilyClient

    key = get_settings().tavily_api_key
    if not key:
        raise ToolFailed("TAVILY_API_KEY is not set")
    return TavilyClient(api_key=key)


def _time_range(months: int | None) -> str | None:
    if not months:
        return None
    if months <= 1:
        return "month"
    return "year" if months <= 12 else None


def search(
    query: str, rules: dict[str, Any], max_results: int, exclude_domains: list[str] | None = None
) -> list[Hit]:
    settings = get_settings()
    blocked = sorted(set((rules.get("blocked_domains") or []) + (exclude_domains or [])))
    if settings.search_provider == "mock":
        from app import mocks

        raw = mocks.search(query, rules, max_results, blocked)
    else:
        kwargs: dict[str, Any] = {
            "query": query[:380],
            "search_depth": "basic",
            "max_results": max_results,
            "timeout": 30,
        }
        if rules.get("allowed_domains"):
            kwargs["include_domains"] = rules["allowed_domains"]
        if blocked:
            kwargs["exclude_domains"] = blocked[:100]
        if time_range := _time_range(rules.get("recency_months")):
            kwargs["time_range"] = time_range
        raw = _cached(
            "search", kwargs, lambda: with_retry(lambda: _client().search(**kwargs), "search")
        )
    hits = []
    for item in (raw or {}).get("results", []):
        url = str(item.get("url") or "")
        if not url:
            continue
        hits.append(
            Hit(
                url=url,
                title=str(item.get("title") or url)[:500],
                snippet=str(item.get("content") or "")[:1000],
                score=float(item.get("score") or 0.0),
                published_at=parse_date(item.get("published_date")),
            )
        )
    return hits


def extract(urls: list[str]) -> list[Page]:
    if not urls:
        return []
    if get_settings().search_provider == "mock":
        from app import mocks

        raw = mocks.extract(urls)
    else:
        raw = _cached(
            "extract",
            urls,
            lambda: with_retry(
                lambda: _client().extract(
                    urls=urls, extract_depth="basic", format="text", timeout=30
                ),
                "extract",
            ),
        )
    pages = []
    for item in (raw or {}).get("results", []):
        text = str(item.get("raw_content") or "")[:MAX_PAGE_CHARS]
        if len(text) >= 200:
            pages.append(Page(url=str(item.get("url")), text=text))
    return pages


def extract_credits(pages: int) -> float:
    return EXTRACT_CREDITS_PER_5 * -(-pages // 5) if pages else 0.0

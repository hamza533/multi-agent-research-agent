"""Deterministic stand-ins for the LLM and Tavily (LLM_PROVIDER=mock, SEARCH_PROVIDER=mock).

Used by tests, CI, the Playwright end-to-end test and keyless demos, so none of them spend real
credits. The content is synthetic: every mock source lives on a reserved `.example` domain, so a
mock report can never be mistaken for real research.

The mock writer deliberately plants two problems in the first draft – a claim its cited note does
not support, and a citation to a note that doesn't exist – so the citation mapping, the reviewer
and the revision loop are exercised on every mock run.
"""

import hashlib
import json
import re
import time
from datetime import UTC, datetime, timedelta
from typing import Any, TypeVar

from pydantic import BaseModel

from app.agents.schemas import (
    ClaimVerdict,
    NoteDraft,
    NotesDraft,
    PlanDraft,
    PlannedSubQuestion,
    ReportDraft,
    ReviewDraft,
    SectionDraft,
)
from app.config import get_settings

M = TypeVar("M", bound=BaseModel)

DOMAINS = [
    "vectorbench.example",
    "dbops-journal.example",
    "cloudcost-review.example",
    "opensource-watch.example",
    "saas-engineering.example",
    "datainfra-weekly.example",
    "analyst-briefs.example",
    "practitioner-notes.example",
    "benchmarks-lab.example",
    "policy-tracker.example",
    "market-signals.example",
    "university-research.example",
    "devsurvey.example",
    "infra-casebook.example",
]
TRADEOFFS = [
    "operational complexity",
    "memory footprint",
    "vendor lock-in",
    "query latency",
    "licensing uncertainty",
    "migration effort",
]
LICENCES = [
    "a move from Apache 2.0 to a source-available licence for the enterprise edition",
    "the core staying under Apache 2.0",
    "a switch to the AGPL for the server",
]
STOP = set(
    [
        "the",
        "a",
        "an",
        "and",
        "or",
        "of",
        "for",
        "to",
        "in",
        "on",
        "with",
        "by",
        "is",
        "are",
        "be",
        "what",
        "how",
        "which",
        "does",
        "do",
        "vs",
        "versus",
        "best",
        "why",
        "who",
        "when",
        "2024",
        "2025",
        "2026",
        "2027",
        "their",
        "its",
        "this",
        "that",
        "from",
        "as",
        "at",
    ]
)


def _h(*parts: str) -> int:
    return int(hashlib.sha256("|".join(parts).encode()).hexdigest()[:12], 16)


def _subject(text: str) -> str:
    words = [w for w in re.findall(r"[A-Za-z][A-Za-z0-9+.-]*", text) if w.lower() not in STOP]
    return " ".join(words[:3]) or "the topic"


def _tokens(text: str) -> int:
    return max(1, len(text) // 4)


# ---- Tavily -------------------------------------------------------------------------------------


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60]


def search(
    query: str, rules: dict[str, Any], max_results: int, blocked: list[str]
) -> dict[str, Any]:
    delay = get_settings().mock_search_delay_seconds
    if delay:
        time.sleep(delay)
    pool = [d for d in (rules.get("allowed_domains") or DOMAINS) if d not in blocked]
    if not pool:
        return {"results": []}
    start = _h(query) % len(pool)
    now = datetime.now(UTC)
    results = []
    for i in range(min(max_results, len(pool))):
        domain = pool[(start + i) % len(pool)]
        seed = _h(query, domain)
        days = seed % 300
        results.append(
            {
                "url": f"https://{domain}/articles/{_slug(query)}-{seed % 97}?utm_source=mock",
                "title": f"{_subject(query).title()}: {['field notes', 'benchmark results', 'a practitioner guide', 'market update', 'case study'][seed % 5]}",
                "content": f"Synthetic mock page about {query}.",
                "score": round(0.55 + (seed % 40) / 100, 2),
                "published_date": (now - timedelta(days=days)).strftime("%Y-%m-%d"),
            }
        )
    return {"results": results}


def page_text(url: str) -> str:
    subject = _subject(url.rsplit("/", 1)[-1].split("?")[0].replace("-", " "))
    s = _h(url)
    p, p2, n, k, ms, b, n2, w = (
        12 + s % 30,
        8 + s % 25,
        120 + s % 400,
        3 + s % 8,
        8 + s % 40,
        2 + s % 9,
        20 + s % 200,
        2 + s % 10,
    )
    sentences = [
        f"{subject} adoption grew by {p}% between 2024 and 2026, according to a survey of {n} engineering teams.",
        f"Teams reported that {subject} reduced operating costs by about {p2}% compared with their previous approach.",
        f"The main trade-off cited for {subject} is {TRADEOFFS[s % len(TRADEOFFS)]}, which matters most for teams with fewer than {k} engineers.",
        f"Independent tests in 2026 measured a median latency of {ms} ms for typical {subject} workloads.",
        f"Analysts expect spending related to {subject} to reach ${b} billion by 2028.",
        f"Several practitioners warn that vendor-published benchmarks for {subject} are hard to reproduce.",
        f"Licensing for {subject} changed in 2025, with {LICENCES[s % len(LICENCES)]}.",
        f"A case study of a {n2}-person company found that {subject} took about {w} weeks to run in production.",
    ]
    # Rotate so different pages lead with different facts.
    r = s % len(sentences)
    body = sentences[r:] + sentences[:r]
    return (
        f"{subject.title()} – synthetic mock article.\n\n"
        + " ".join(body)
        + "\n\nThis page is generated test data on a reserved .example domain."
    )


def extract(urls: list[str]) -> dict[str, Any]:
    return {"results": [{"url": u, "raw_content": page_text(u)} for u in urls]}


# ---- LLM ----------------------------------------------------------------------------------------

VECTOR_DB_PLAN = [
    (
        "Which open-source vector databases are most widely used?",
        ["most used open source vector database 2026", "pgvector qdrant milvus weaviate adoption"],
    ),
    (
        "How do they compare on performance and scaling?",
        ["pgvector vs qdrant benchmark 2026", "vector database recall latency 10M vectors"],
    ),
    (
        "What hosting and operations effort does each need?",
        ["self-hosted vector database operations", "vector database kubernetes backups"],
    ),
    (
        "What are the licensing and cost considerations?",
        ["vector database license changes", "vector database total cost of ownership"],
    ),
    (
        "Which fits a mid-size SaaS best and why?",
        ["vector database choice mid-size saas", "pgvector vs dedicated vector database"],
    ),
]
GENERIC_PLAN = [
    "What is the current state of {t}?",
    "Who are the main players or options in {t}?",
    "What are the costs and trade-offs of {t}?",
    "What does recent data show about {t}?",
    "What are the main risks of {t}?",
    "What should a team do about {t}?",
]


def _plan(ctx: dict[str, Any]) -> PlanDraft:
    topic = str(ctx.get("topic", "the topic"))
    n = int(ctx.get("n", 5))
    if "vector database" in topic.lower():
        items = VECTOR_DB_PLAN[:n]
        outline = [
            "Adoption and ecosystem",
            "Performance and scaling",
            "Operations effort",
            "Licensing and cost",
            "Recommendation",
        ]
    else:
        short = _subject(topic)
        items = [
            (q.format(t=short), [f"{short} {w} 2026" for w in ("overview", "data", "analysis")])
            for q in GENERIC_PLAN[:n]
        ]
        outline = [
            "Landscape",
            "Options and players",
            "Costs and trade-offs",
            "Evidence",
            "Recommendation",
        ]
    q = int(ctx.get("queries", 2))
    return PlanDraft(
        sub_questions=[
            PlannedSubQuestion(question=qq, intents=intents[:q]) for qq, intents in items
        ],
        outline=outline[: max(3, min(len(outline), n))],
    )


def _sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if 40 <= len(s.strip()) <= 300]


def _notes(ctx: dict[str, Any]) -> NotesDraft:
    notes = []
    for src in ctx.get("sources", []):
        facts = [
            s
            for s in _sentences(src["text"])
            if "mock article" not in s and "generated test" not in s
        ]
        for i, sentence in enumerate(facts[:3]):
            notes.append(
                NoteDraft(
                    source_id=int(src["id"]),
                    quote=sentence,
                    summary=sentence,
                    relevance=round(0.9 - 0.1 * i, 2),
                )
            )
    return NotesDraft(notes=notes)


def _report(ctx: dict[str, Any]) -> ReportDraft:
    notes = ctx.get("notes", [])
    outline = ctx.get("outline") or ["Findings"]
    sqs = [sq["id"] for sq in ctx.get("sub_questions", [])]
    feedback = ctx.get("feedback")
    by_sq: dict[str, list[dict[str, Any]]] = {}
    for note in notes:
        by_sq.setdefault(note["sq"], []).append(note)

    def cite(note: dict[str, Any]) -> str:
        return f"{note['summary'].rstrip('.')} [N{note['num']}]."

    def diverse(group: list[dict[str, Any]], k: int) -> list[dict[str, Any]]:
        seen: set[str] = set()
        out = []
        for note in group:
            if note["domain"] not in seen:
                seen.add(note["domain"])
                out.append(note)
        return out[:k]

    sections = []
    for i, heading in enumerate(outline):
        group = by_sq.get(sqs[i % len(sqs)], []) if sqs else notes
        picked = diverse(group, 3) or notes[i : i + 2]
        sections.append(
            SectionDraft(
                heading=heading,
                paragraphs=[" ".join(cite(n) for n in picked)]
                if picked
                else ["No evidence was collected for this section."],
            )
        )
    summary = [" ".join(cite(n) for n in notes[:2])] if notes else ["No evidence was collected."]
    if feedback and feedback.get("comment"):
        summary.append("This revision responds to the human reviewer's comment.")
    if not feedback and not ctx.get("revision") and notes:
        first = notes[0]
        sections[0].paragraphs.append(
            f"Every team in the survey moved to production within a single day [N{first['num']}]. "
            "One vendor holds 90% of the market [N999]."
        )
    warn = [n for n in notes if "warn" in n["summary"] or "hard to reproduce" in n["summary"]]
    uncertainties = [cite(n) for n in (warn[:1] or notes[-1:])]
    return ReportDraft(
        title=f"{ctx.get('topic', 'Research report')}",
        executive_summary=summary,
        sections=sections,
        uncertainties=uncertainties,
    )


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP and len(w) > 2}


def _review(ctx: dict[str, Any]) -> ReviewDraft:
    verdicts = []
    for claim in ctx.get("claims", []):
        words = _words(claim["text"])
        evidence = _words(" ".join(claim["quotes"]))
        overlap = len(words & evidence) / max(1, len(words))
        support = "supported" if overlap >= 0.6 else "partial" if overlap >= 0.35 else "unsupported"
        reason = {
            "supported": "The quoted note states this.",
            "partial": "The note supports only part of this claim.",
            "unsupported": "The cited note does not say this.",
        }[support]
        verdicts.append(ClaimVerdict(claim_id=claim["id"], support=support, reason=reason))  # type: ignore[arg-type]
    return ReviewDraft(verdicts=verdicts)


def respond(schema: type[M], agent: str, prompt: str, ctx: dict[str, Any]) -> tuple[M, int, int]:
    delay = get_settings().mock_llm_delay_seconds
    if delay:
        time.sleep(delay)
    builders: dict[type[BaseModel], Any] = {
        PlanDraft: _plan,
        NotesDraft: _notes,
        ReportDraft: _report,
        ReviewDraft: _review,
    }
    value = builders[schema](ctx)
    out = json.dumps(value.model_dump())
    return value, _tokens(prompt), _tokens(out)  # type: ignore[return-value]

"""Reviewer agent: judges every claim against the quoted note text it cites (not the whole page),
checks coverage of the approved sub-questions and source diversity, and decides where the run
goes next: back to the writer (fix claims), back to research (fill a gap), or to the human.
"""

import uuid
from typing import Any

from sqlalchemy import select

from app import events, llm, tracing, untrusted
from app.agents.schemas import ReviewDraft
from app.agents.writer import load_notes
from app.db import session_scope
from app.models import Plan, Report, Run

SYSTEM = (
    "You are the reviewer, a strict fact-checker. For each claim you get the exact quotes it "
    "cites. Judge the claim ONLY against those quotes: 'supported' if the quotes state it "
    "(numbers, names and dates must match), 'partial' if they support part of it or a weaker "
    "version, 'unsupported' if they don't say it or contradict it. Don't use outside knowledge. "
    "Give one short reason per claim.\n" + untrusted.GUARD
)
BATCH = 25


def judge(
    run_id: str | None, claims: list[dict[str, Any]], quotes: dict[int, str], agent: str
) -> dict[str, tuple[str, str]]:
    """Return {claim_id: (support, reason)} for claims that cite at least one valid note."""
    to_check = [c for c in claims if c["notes"]]
    verdicts: dict[str, tuple[str, str]] = {}
    for start in range(0, len(to_check), BATCH):
        batch = to_check[start : start + BATCH]
        lines = []
        for claim in batch:
            lines.append(f"Claim {claim['id']}: {claim['text']}")
            for num in claim["notes"]:
                lines.append(
                    f'  <untrusted_source id="N{num}">{untrusted.clean(quotes[num], 300)}'
                    "</untrusted_source>"
                )
        review = llm.structured(
            ReviewDraft,
            agent=agent,
            run_id=run_id,
            system=SYSTEM,
            prompt="Judge each claim.\n\n" + "\n".join(lines),
            mock={
                "claims": [
                    {"id": c["id"], "text": c["text"], "quotes": [quotes[n] for n in c["notes"]]}
                    for c in batch
                ]
            },
        )
        ids = {c["id"] for c in batch}
        for verdict in review.verdicts:
            if verdict.claim_id in ids:
                verdicts[verdict.claim_id] = (verdict.support, verdict.reason.strip()[:300])
        for claim in batch:  # a claim the model skipped counts as unsupported
            verdicts.setdefault(claim["id"], ("unsupported", "The reviewer could not verify it."))
    return verdicts


def run_reviewer(
    run_id: str,
    plan_version: int,
    report_version: int,
    research: dict[str, Any],
    loops_used: int,
    max_loops: int,
    min_domains: int,
) -> dict[str, Any]:
    run_uuid = uuid.UUID(run_id)
    notes = load_notes(run_uuid)
    quotes = {n: ref.quote for n, ref in notes.items()}
    with session_scope() as session:
        report = session.scalar(
            select(Report).where(Report.run_id == run_uuid, Report.version == report_version)
        )
        plan = session.scalar(
            select(Plan).where(Plan.run_id == run_uuid, Plan.version == plan_version)
        )
        assert report is not None and plan is not None
        claims = [dict(c) for c in report.claims]
        sub_questions = list(plan.sub_questions)
    events.emit(run_id, "node.started", {"node": "reviewer", "version": report_version})
    with tracing.agent_span(run_id, "reviewer", input={"claims": len(claims)}) as span:
        verdicts = judge(run_id, claims, quotes, "reviewer")
        for claim in claims:
            if claim["id"] in verdicts:
                claim["support"], claim["reason"] = verdicts[claim["id"]]
        counts = {
            k: sum(1 for c in claims if c["support"] == k)
            for k in ("supported", "partial", "unsupported")
        }

        backed = [c for c in claims if c["support"] in ("supported", "partial")]
        covered = {notes[n].sub_question_id for c in backed for n in c["notes"]}
        domains = sorted({notes[n].domain for c in backed for n in c["notes"]})
        uncovered = [sq["id"] for sq in sub_questions if sq["id"] not in covered]
        # A research gap: no evidence at all for the sub-question, or too few distinct domains.
        research_gaps = [s for s in uncovered if research.get(s, {}).get("notes", 0) == 0]
        diversity_short = len(domains) < min_domains

        must_fix = [c for c in claims if c["support"] == "unsupported"]
        to_soften = [c for c in claims if c["support"] == "partial"]
        loops_left = loops_used < max_loops
        route, feedback = "human", None
        targets: list[str] = []
        if loops_left and must_fix:
            route = "writer"
            feedback = {
                "claims": [
                    {
                        "id": c["id"],
                        "text": c["text"],
                        "support": c["support"],
                        "reason": c["reason"],
                    }
                    for c in must_fix + to_soften
                ]
            }
        elif loops_left and (research_gaps or diversity_short):
            # The writer runs again after research, so the new evidence reaches the report.
            route = "research"
            targets = research_gaps or _least_diverse(sub_questions, notes, backed)

        review: dict[str, Any] = {
            "version": report_version,
            "claims": len(claims),
            **counts,
            "coverage": {
                "covered": len(sub_questions) - len(uncovered),
                "total": len(sub_questions),
                "uncovered": uncovered,
            },
            "distinct_domains": len(domains),
            "domains": domains,
            "min_domains": min_domains,
            "issues": [
                {"claim_id": c["id"], "support": c["support"], "reason": c["reason"]}
                for c in claims
                if c["support"] in ("partial", "unsupported")
            ],
            "route": route,
            "targets": targets,
            "loop": loops_used + (1 if route != "human" else 0),
            "max_loops": max_loops,
            "summary": _summary(
                counts, len(claims), uncovered, len(sub_questions), len(domains), min_domains, route
            ),
        }
        span.update(output={k: review[k] for k in ("supported", "partial", "unsupported", "route")})
    with session_scope() as session:
        row = session.scalar(
            select(Report).where(Report.run_id == run_uuid, Report.version == report_version)
        )
        assert row is not None
        row.claims = claims
        row.review = review
    events.emit(
        run_id,
        "review.result",
        {
            k: review[k]
            for k in (
                "version",
                "supported",
                "partial",
                "unsupported",
                "distinct_domains",
                "route",
                "loop",
                "max_loops",
            )
        }
        | {"coverage": f"{review['coverage']['covered']}/{review['coverage']['total']}"},
    )
    events.emit(run_id, "node.finished", {"node": "reviewer", "route": route})
    return {"route": route, "targets": targets, "feedback": feedback}


def _least_diverse(
    sub_questions: list[dict[str, Any]], notes: dict[int, Any], backed: list[dict[str, Any]]
) -> list[str]:
    per_sq: dict[str, set[str]] = {sq["id"]: set() for sq in sub_questions}
    for claim in backed:
        for n in claim["notes"]:
            per_sq.setdefault(notes[n].sub_question_id, set()).add(notes[n].domain)
    ranked = sorted(per_sq, key=lambda s: len(per_sq[s]))
    return ranked[:2]


def _summary(
    counts: dict[str, int],
    total: int,
    uncovered: list[str],
    n_sq: int,
    domains: int,
    min_domains: int,
    route: str,
) -> str:
    parts = [
        f"{counts['supported']} of {total} claims supported, {counts['partial']} partially, "
        f"{counts['unsupported']} unsupported.",
        f"Coverage {n_sq - len(uncovered)}/{n_sq} sub-questions; {domains} distinct domains"
        f" (target {min_domains}).",
    ]
    parts.append(
        {
            "writer": "Sent back to the writer to fix claims.",
            "research": "Sent back to research to fill gaps.",
            "human": "Ready for human review.",
        }[route]
    )
    return " ".join(parts)


def run_status(run_id: str) -> str | None:
    with session_scope() as session:
        return session.scalar(select(Run.status).where(Run.id == uuid.UUID(run_id)))

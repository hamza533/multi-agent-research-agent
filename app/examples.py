"""Example reports for the library gallery (SPEC 7: always available, even when free tiers are used up).

`export_run()` turns a finished run into a self-contained JSON document (run, approved plan,
sources, notes, events and report versions); `import_run()` loads one as an example run with a
fixed ID, so seeding is idempotent. Examples are committed under sample_data/examples/.

    python -m app.examples export <run_id> sample_data/examples/<name>.json
"""

import json
import sys
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select

from app.db import session_scope
from app.graph.version import GRAPH_VERSION
from app.models import Note, Plan, Report, Run, RunEvent, Source

EXAMPLES_DIR = Path(__file__).resolve().parent.parent / "sample_data" / "examples"
RUN_FIELDS = (
    "topic",
    "options",
    "status",
    "budgets",
    "tokens_in",
    "tokens_out",
    "llm_calls",
    "search_calls",
    "extract_calls",
    "tavily_credits",
    "active_seconds",
    "partial_reason",
)
REPORT_FIELDS = (
    "version",
    "title",
    "markdown",
    "body",
    "claims",
    "citations",
    "sources",
    "review",
    "is_partial",
    "partial_reason",
    "status",
    "trigger",
    "human_comment",
    "override_reason",
    "tags",
)


def _dt(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def export_run(run_id: uuid.UUID) -> dict[str, Any]:
    with session_scope() as session:
        run = session.get(Run, run_id)
        if run is None:
            raise SystemExit(f"run {run_id} not found")
        plan = session.scalar(
            select(Plan).where(Plan.run_id == run_id).order_by(Plan.version.desc())
        )
        assert plan is not None
        sources = list(session.scalars(select(Source).where(Source.run_id == run_id)))
        notes = list(session.scalars(select(Note).where(Note.run_id == run_id)))
        reports = list(
            session.scalars(select(Report).where(Report.run_id == run_id).order_by(Report.version))
        )
        events = list(
            session.scalars(
                select(RunEvent).where(RunEvent.run_id == run_id).order_by(RunEvent.seq)
            )
        )
        return {
            "format": 1,
            "run": {f: getattr(run, f) for f in RUN_FIELDS}
            | {
                "est_cost_usd": str(run.est_cost_usd),
                "created_at": _dt(run.created_at),
                "finished_at": _dt(run.finished_at),
            },
            "plan": {
                "version": 1,
                "sub_questions": plan.sub_questions,
                "outline": plan.outline,
                "estimate": plan.estimate,
                "approved_at": _dt(plan.approved_at),
            },
            "sources": [
                {
                    "id": s.id,
                    "sub_question_id": s.sub_question_id,
                    "canonical_url": s.canonical_url,
                    "url": s.url,
                    "title": s.title,
                    "domain": s.domain,
                    "published_at": _dt(s.published_at),
                    "quality_score": s.quality_score,
                    "round": s.round,
                }
                for s in sources
            ],
            "notes": [
                {
                    "num": n.num,
                    "sub_question_id": n.sub_question_id,
                    "source_id": n.source_id,
                    "quote": n.quote,
                    "summary": n.summary,
                    "relevance": n.relevance,
                    "round": n.round,
                }
                for n in notes
            ],
            "reports": [
                {f: getattr(r, f) for f in REPORT_FIELDS}
                | {"created_at": _dt(r.created_at), "approved_at": _dt(r.approved_at)}
                for r in reports
            ],
            "events": [
                {"seq": e.seq, "type": e.type, "payload": e.payload, "ts": _dt(e.ts)}
                for e in events
            ],
        }


def _parse(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value else None


def import_run(data: dict[str, Any], key: str) -> bool:
    """Load an exported run as an example. Returns False when it is already there."""
    run_id = uuid.uuid5(uuid.NAMESPACE_URL, f"scout-research-example:{key}")
    with session_scope() as session:
        if session.get(Run, run_id) is not None:
            return False
        r = data["run"]
        run = Run(
            id=run_id,
            **{f: r[f] for f in RUN_FIELDS},
            est_cost_usd=r["est_cost_usd"],
            graph_version=GRAPH_VERSION,
            event_seq=len(data["events"]),
            is_example=True,
            created_at=_parse(r["created_at"]),
            finished_at=_parse(r["finished_at"]),
        )
        session.add(run)
        session.flush()
        p = data["plan"]
        session.add(
            Plan(
                run_id=run_id,
                version=1,
                sub_questions=p["sub_questions"],
                outline=p["outline"],
                estimate=p["estimate"],
                approved_at=_parse(p["approved_at"]),
            )
        )
        id_map: dict[int, int] = {}
        for s in data["sources"]:
            src = Source(
                run_id=run_id,
                sub_question_id=s["sub_question_id"],
                canonical_url=s["canonical_url"],
                url=s["url"],
                title=s["title"],
                domain=s["domain"],
                published_at=_parse(s["published_at"]),
                quality_score=s["quality_score"],
                round=s["round"],
            )
            session.add(src)
            session.flush()
            id_map[s["id"]] = src.id
        for n in data["notes"]:
            session.add(
                Note(
                    run_id=run_id,
                    num=n["num"],
                    sub_question_id=n["sub_question_id"],
                    source_id=id_map[n["source_id"]],
                    quote=n["quote"],
                    summary=n["summary"],
                    relevance=n["relevance"],
                    round=n["round"],
                )
            )
        for rep in data["reports"]:
            sources = [
                {**s, "source_id": id_map.get(s["source_id"], s["source_id"])}
                for s in rep["sources"]
            ]
            session.add(
                Report(
                    run_id=run_id,
                    **{f: rep[f] for f in REPORT_FIELDS if f != "sources"},
                    sources=sources,
                    created_at=_parse(rep["created_at"]),
                    approved_at=_parse(rep["approved_at"]),
                )
            )
        for e in data["events"]:
            session.add(
                RunEvent(
                    run_id=run_id,
                    seq=e["seq"],
                    type=e["type"],
                    payload=e["payload"],
                    ts=_parse(e["ts"]),
                )
            )
    return True


def load_all() -> int:
    added = 0
    for path in sorted(EXAMPLES_DIR.glob("*.json")):
        if import_run(json.loads(path.read_text(encoding="utf-8")), path.stem):
            added += 1
    return added


def remove_all() -> None:
    with session_scope() as session:
        session.execute(delete(Run).where(Run.is_example.is_(True)))


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "export":
        out = Path(sys.argv[3])
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(
            json.dumps(export_run(uuid.UUID(sys.argv[2])), indent=1, default=str), encoding="utf-8"
        )
        print(f"Wrote {out}")
    else:
        raise SystemExit(__doc__)

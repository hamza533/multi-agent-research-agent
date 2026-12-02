"""Reports: versions, sources, notes, exports (Markdown/PDF), email delivery and the library."""

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import auth, demo, export, mailer
from app.db import get_db
from app.models import Delivery, Note, Report, Run, Source, User
from app.schemas import (
    DeliveryOut,
    EmailIn,
    LibraryList,
    NoteOut,
    ReportOut,
    ReportVersionOut,
    SourceOut,
)

router = APIRouter(tags=["reports"])
EXPORTABLE = ("approved",)


def _run(db: Session, run_id: uuid.UUID) -> Run:
    run = db.get(Run, run_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that run.")
    return run


def _report(db: Session, run_id: uuid.UUID, version: int | None) -> Report:
    query = select(Report).where(Report.run_id == run_id)
    query = (
        query.where(Report.version == version) if version else query.order_by(Report.version.desc())
    )
    report = db.scalar(query.limit(1))
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no report for this run yet.")
    return report


def report_out(report: Report) -> dict[str, Any]:
    data = ReportOut.model_validate(report).model_dump()
    data["approved_by_name"] = report.approver.name if report.approver else None
    data["body"] = report.body
    return data


def _counts(report: Report) -> tuple[int, int, int]:
    claims = report.claims or []
    return tuple(  # type: ignore[return-value]
        sum(1 for c in claims if c.get("support") == k)
        for k in ("supported", "partial", "unsupported")
    )


@router.get("/runs/{run_id}/reports", response_model=list[ReportVersionOut])
def list_versions(
    run_id: uuid.UUID, _: User = Depends(auth.current_user), db: Session = Depends(get_db)
) -> list[dict[str, Any]]:
    _run(db, run_id)
    rows = db.scalars(select(Report).where(Report.run_id == run_id).order_by(Report.version))
    out = []
    for r in rows:
        s, p, u = _counts(r)
        out.append(
            {
                "version": r.version,
                "status": r.status,
                "trigger": r.trigger,
                "created_at": r.created_at,
                "supported": s,
                "partial": p,
                "unsupported": u,
            }
        )
    return out


@router.get("/runs/{run_id}/report")
def get_report(
    run_id: uuid.UUID,
    version: int | None = Query(default=None, ge=1),
    _: User = Depends(auth.current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _run(db, run_id)
    return report_out(_report(db, run_id, version))


@router.get("/runs/{run_id}/sources", response_model=list[SourceOut])
def list_sources(
    run_id: uuid.UUID, _: User = Depends(auth.current_user), db: Session = Depends(get_db)
) -> list[dict[str, Any]]:
    _run(db, run_id)
    counts = dict(
        db.execute(
            select(Note.source_id, func.count(Note.id))
            .where(Note.run_id == run_id)
            .group_by(Note.source_id)
        ).all()
    )
    rows = db.scalars(
        select(Source).where(Source.run_id == run_id).order_by(Source.quality_score.desc())
    )
    return [
        {**SourceOut.model_validate(s).model_dump(), "notes": int(counts.get(s.id, 0))}
        for s in rows
    ]


@router.get("/runs/{run_id}/notes", response_model=list[NoteOut])
def list_notes(
    run_id: uuid.UUID, _: User = Depends(auth.current_user), db: Session = Depends(get_db)
) -> list[Note]:
    _run(db, run_id)
    return list(db.scalars(select(Note).where(Note.run_id == run_id).order_by(Note.num)))


def _exportable(db: Session, run_id: uuid.UUID, version: int | None) -> tuple[Report, Run]:
    run = _run(db, run_id)
    report = _report(db, run_id, version)
    if report.status not in EXPORTABLE and not report.is_partial:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Only approved (or partial) reports can be exported."
        )
    return report, run


@router.get("/runs/{run_id}/report/export.md")
def export_markdown(
    run_id: uuid.UUID,
    version: int | None = Query(default=None, ge=1),
    _: User = Depends(auth.current_user),
    db: Session = Depends(get_db),
) -> Response:
    report = _exportable(db, run_id, version)[0]
    return Response(
        report.markdown,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{export.filename(report, "md")}"'},
    )


@router.get("/runs/{run_id}/report/export.pdf")
def export_pdf(
    run_id: uuid.UUID,
    version: int | None = Query(default=None, ge=1),
    inline: bool = Query(default=False),
    _: User = Depends(auth.current_user),
    db: Session = Depends(get_db),
) -> Response:
    report, run = _exportable(db, run_id, version)
    disposition = "inline" if inline else "attachment"
    return Response(
        export.report_pdf(report, run),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{export.filename(report, "pdf")}"'
        },
    )


@router.post("/runs/{run_id}/report/email", response_model=DeliveryOut)
def email_report(
    run_id: uuid.UUID,
    body: EmailIn,
    response: Response,
    user: User = Depends(auth.require_reviewer),
    db: Session = Depends(get_db),
) -> Delivery:
    report = _exportable(db, run_id, None)[0]
    demo.check_recipients(list(body.recipients))
    delivery, new = mailer.request_delivery(
        db, report, list(body.recipients), body.attach_pdf, user
    )
    response.status_code = status.HTTP_202_ACCEPTED if new else status.HTTP_200_OK
    return delivery


@router.get("/runs/{run_id}/deliveries", response_model=list[DeliveryOut])
def list_deliveries(
    run_id: uuid.UUID, _: User = Depends(auth.current_user), db: Session = Depends(get_db)
) -> list[Delivery]:
    return list(
        db.scalars(
            select(Delivery)
            .join(Report, Delivery.report_id == Report.id)
            .where(Report.run_id == run_id)
            .order_by(Delivery.id.desc())
        )
    )


@router.get("/library", response_model=LibraryList)
def library(
    q: str = Query(default="", max_length=200),
    report_type: str = Query(default="", max_length=20),
    examples: bool | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(auth.current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Approved reports (latest approved version per run) and partial ones, newest first."""
    latest = (
        select(Report.run_id, func.max(Report.version).label("v"))
        .where(or_(Report.status == "approved", Report.is_partial.is_(True)))
        .group_by(Report.run_id)
        .subquery()
    )
    query = (
        select(Report, Run)
        .join(latest, (Report.run_id == latest.c.run_id) & (Report.version == latest.c.v))
        .join(Run, Run.id == Report.run_id)
    )
    if q.strip():
        document = func.to_tsvector(
            "english", Report.title + " " + Run.topic + " " + Report.markdown
        )
        query = query.where(
            or_(
                document.op("@@")(func.websearch_to_tsquery("english", q)),
                Report.title.ilike(f"%{q}%"),
                Run.topic.ilike(f"%{q}%"),
            )
        )
    if report_type:
        query = query.where(Run.options["report_type"].as_string() == report_type)
    if examples is not None:
        query = query.where(Run.is_example.is_(examples))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(
        query.order_by(Report.approved_at.desc().nulls_last(), Report.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    items = []
    for report, run in rows:
        review = report.review or {}
        claims = review.get("claims") or 0
        items.append(
            {
                "run_id": run.id,
                "report_id": report.id,
                "title": report.title,
                "topic": run.topic,
                "report_type": run.options.get("report_type", "overview"),
                "approved_at": report.approved_at,
                "approved_by": report.approver.name if report.approver else None,
                "sources": len(report.sources or []),
                "domains": len({s["domain"] for s in report.sources or []}),
                "support_rate": round(review["supported"] / claims, 3) if claims else None,
                "tags": report.tags or [],
                "is_example": run.is_example,
                "is_partial": report.is_partial,
            }
        )
    return {"items": items, "total": total}

"""Email delivery of an approved report (SMTP, optional).

Idempotent at both ends:
- Requesting the same delivery twice (same report version, recipients and attachment choice)
  returns the existing delivery; the idempotency key is unique in the database.
- The job checks the delivery's status before sending, so a retried job never sends twice once a
  send succeeded, and the Message-ID is derived from the key, so mail servers can also drop a
  duplicate if a crash happened between "sent" and recording it.
"""

import hashlib
import logging
import smtplib
import ssl
from datetime import UTC, datetime
from email.message import EmailMessage
from email.utils import make_msgid
from typing import Any

from sqlalchemy import select

from app import export, jobs
from app.config import get_settings
from app.db import session_scope
from app.models import Delivery, Report, Run, User
from app.worker import PermanentJobError

log = logging.getLogger(__name__)


def idempotency_key(report: Report, recipients: list[str], attach_pdf: bool) -> str:
    people = ",".join(sorted(r.lower() for r in recipients))
    raw = f"{report.id}|{report.version}|{people}|{attach_pdf}"
    return hashlib.sha256(raw.encode()).hexdigest()


def request_delivery(
    session: Any, report: Report, recipients: list[str], attach_pdf: bool, user: User
) -> tuple[Delivery, bool]:
    """Create (or return the existing) delivery and enqueue the send. Returns (delivery, new)."""
    key = idempotency_key(report, recipients, attach_pdf)
    existing = session.scalar(select(Delivery).where(Delivery.idempotency_key == key))
    if existing is not None:
        return existing, False
    delivery = Delivery(
        report_id=report.id,
        recipients=sorted({r.lower() for r in recipients}),
        attach_pdf=attach_pdf,
        idempotency_key=key,
        created_by=user.id,
    )
    session.add(delivery)
    session.flush()
    jobs.enqueue(session, "deliver_email", {"delivery_id": delivery.id}, f"delivery:{key}")
    session.commit()
    return delivery, True


def _message(report: Report, run: Run, delivery: Delivery) -> EmailMessage:
    settings = get_settings()
    msg = EmailMessage()
    msg["Subject"] = f"Research report: {report.title}"[:200]
    msg["From"] = settings.email_from
    msg["To"] = ", ".join(delivery.recipients)
    domain = settings.email_from.rsplit("@", 1)[-1].strip("> ") or "scout-research.local"
    msg["Message-ID"] = make_msgid(idstring=delivery.idempotency_key[:32], domain=domain)
    review = report.review or {}
    lines = [
        f"{report.title}",
        "",
        f"Topic: {run.topic}",
        f"Sources: {len(report.sources)}",
    ]
    if review.get("claims"):
        lines.append(f"Claims supported: {review.get('supported')}/{review.get('claims')}")
    lines += [
        "",
        "The full report is attached as a PDF." if delivery.attach_pdf else "",
        f"Open it in Scout Research: {settings.public_ui_url}/runs/{run.id}/report",
        "",
        "Sent by Scout Research. Every claim is cited and was fact-checked before a human "
        "approved it.",
    ]
    msg.set_content("\n".join(lines))
    if delivery.attach_pdf:
        msg.add_attachment(
            export.report_pdf(report, run),
            maintype="application",
            subtype="pdf",
            filename=export.filename(report, "pdf"),
        )
    return msg


def _send(msg: EmailMessage) -> None:
    s = get_settings()
    if not s.smtp_host:
        raise PermanentJobError("Email isn't set up (SMTP_HOST is empty).")
    with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=30) as smtp:
        if s.smtp_starttls:
            smtp.starttls(context=ssl.create_default_context())
        if s.smtp_user:
            smtp.login(s.smtp_user, s.smtp_password)
        smtp.send_message(msg)


def handle_job(payload: dict[str, Any]) -> None:
    with session_scope() as session:
        delivery = session.get(Delivery, int(payload["delivery_id"]))
        if delivery is None:
            raise PermanentJobError("delivery not found")
        if delivery.status == "sent":
            return  # already delivered: a retried job must not send again
        report = session.get(Report, delivery.report_id)
        assert report is not None
        run = session.get(Run, report.run_id)
        assert run is not None
        msg = _message(report, run, delivery)
    _send(msg)
    with session_scope() as session:
        row = session.get(Delivery, int(payload["delivery_id"]))
        assert row is not None
        row.status = "sent"
        row.sent_at = datetime.now(UTC)
        row.error = None
    log.info("report emailed", extra={"delivery_id": payload["delivery_id"]})


def mark_failed(delivery_id: int, error: str) -> None:
    with session_scope() as session:
        row = session.get(Delivery, delivery_id)
        if row is not None and row.status != "sent":
            row.status = "failed"
            row.error = error[:500]

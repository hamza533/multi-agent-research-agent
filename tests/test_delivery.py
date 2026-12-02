"""M5: Markdown + PDF export, idempotent email delivery, versions and the report library."""

import uuid
from email.message import EmailMessage
from typing import Any, ClassVar

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Delivery, Job
from tests.conftest import login, run_jobs
from tests.test_graph import approve_plan, start


def approved_run(client: TestClient, db: Session) -> tuple[str, dict[str, str]]:
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    approve_plan(client, h, run_id)
    r = client.post(f"/runs/{run_id}/report/decision", json={"action": "approve"}, headers=h)
    assert r.status_code == 200
    run_jobs()
    return run_id, h


class FakeSMTP:
    sent: ClassVar[list[EmailMessage]] = []

    def __init__(self, host: str, port: int, timeout: int) -> None:
        self.host = host

    def __enter__(self) -> "FakeSMTP":
        return self

    def __exit__(self, *_: Any) -> None:
        return None

    def starttls(self, context: Any) -> None:
        return None

    def login(self, user: str, password: str) -> None:
        return None

    def send_message(self, msg: EmailMessage) -> None:
        FakeSMTP.sent.append(msg)


def test_versions_sources_and_notes(client: TestClient, db: Session) -> None:
    run_id, _ = approved_run(client, db)
    versions = client.get(f"/runs/{run_id}/reports").json()
    assert [v["version"] for v in versions] == [1, 2]
    assert versions[0]["status"] == "superseded" and versions[0]["unsupported"] >= 1
    assert versions[1]["status"] == "approved"
    v1 = client.get(f"/runs/{run_id}/report", params={"version": 1}).json()
    assert v1["version"] == 1 and v1["review"]["route"] == "writer"
    latest = client.get(f"/runs/{run_id}/report").json()
    assert latest["approved_by_name"] and latest["body"][0]["heading"] == "Executive summary"
    sources = client.get(f"/runs/{run_id}/sources").json()
    notes = client.get(f"/runs/{run_id}/notes").json()
    assert sources and notes and sum(s["notes"] for s in sources) == len(notes)
    assert all(len(n["quote"]) <= 300 for n in notes)


def test_markdown_and_pdf_export(client: TestClient, db: Session) -> None:
    run_id, _ = approved_run(client, db)
    md = client.get(f"/runs/{run_id}/report/export.md")
    assert md.status_code == 200
    assert "attachment" in md.headers["content-disposition"]
    text = md.text
    assert text.startswith("# ") and "## Sources" in text
    assert "](https://" in text and "[N" not in text
    pdf = client.get(f"/runs/{run_id}/report/export.pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert len(pdf.content) > 5_000

    # Citations link to the numbered source list, and sources link to their URLs.
    from weasyprint import HTML

    from app import export
    from app.models import Report, Run

    report = db.scalars(select(Report).where(Report.status == "approved")).one()
    run = db.get(Run, report.run_id)
    assert run is not None
    document = HTML(string=export.report_html(report, run)).render()
    links = [link for page in document.pages for link in page.links]
    kinds = {link[0] for link in links}
    assert {"internal", "external"} <= kinds
    targets = {link[1] for link in links}
    assert "source-1" in targets
    assert report.sources[0]["url"] in targets


def test_draft_cannot_be_exported(client: TestClient, db: Session) -> None:
    h = login(client, db, "analyst", "reviewer")
    run_id = start(client, h)
    approve_plan(client, h, run_id)
    assert client.get(f"/runs/{run_id}/report/export.pdf").status_code == 409


def test_email_delivery_is_idempotent(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
    set_env,  # type: ignore[no-untyped-def]
) -> None:
    import smtplib

    set_env("SMTP_HOST", "smtp.example.com")
    FakeSMTP.sent = []
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    run_id, h = approved_run(client, db)
    body = {"recipients": ["Client@Example.com"], "attach_pdf": True}
    first = client.post(f"/runs/{run_id}/report/email", json=body, headers=h)
    second = client.post(f"/runs/{run_id}/report/email", json=body, headers=h)
    assert first.status_code == 202 and second.status_code == 200
    assert first.json()["id"] == second.json()["id"]
    run_jobs()
    run_jobs()
    assert len(FakeSMTP.sent) == 1
    msg = FakeSMTP.sent[0]
    assert msg["To"] == "client@example.com"
    assert any(p.get_content_type() == "application/pdf" for p in msg.iter_attachments())
    deliveries = client.get(f"/runs/{run_id}/deliveries").json()
    assert deliveries[0]["status"] == "sent"

    # A job that runs again after a successful send does not send a second email.
    delivery = db.scalars(select(Delivery)).one()
    from app import mailer

    mailer.handle_job({"delivery_id": delivery.id})
    assert len(FakeSMTP.sent) == 1


def test_email_needs_reviewer_and_allowlist_in_demo(
    client: TestClient,
    db: Session,
    set_env,  # type: ignore[no-untyped-def]
) -> None:
    run_id, h = approved_run(client, db)
    set_env("DEMO_MODE", "true")
    set_env("DEMO_EMAIL_ALLOWLIST", "ok@example.com")
    r = client.post(
        f"/runs/{run_id}/report/email", json={"recipients": ["no@example.com"]}, headers=h
    )
    assert r.status_code == 403 and "allow-listed" in r.json()["detail"]
    r = client.post(
        f"/runs/{run_id}/report/email", json={"recipients": ["ok@example.com"]}, headers=h
    )
    assert r.status_code == 202
    bad = client.post(
        f"/runs/{run_id}/report/email", json={"recipients": ["not an email"]}, headers=h
    )
    assert bad.status_code == 422


def test_email_without_smtp_fails_visibly(client: TestClient, db: Session) -> None:
    run_id, h = approved_run(client, db)
    client.post(f"/runs/{run_id}/report/email", json={"recipients": ["a@example.com"]}, headers=h)
    run_jobs()
    delivery = client.get(f"/runs/{run_id}/deliveries").json()[0]
    assert delivery["status"] == "failed" and "SMTP" in delivery["error"]
    assert db.scalars(select(Job).where(Job.kind == "deliver_email")).one().status == "dead"


def test_library_search_and_filters(client: TestClient, db: Session) -> None:
    run_id, _ = approved_run(client, db)
    items = client.get("/library").json()["items"]
    assert [i["run_id"] for i in items] == [run_id]
    item = items[0]
    assert item["report_type"] == "comparison" and item["sources"] > 0
    assert 0 < item["support_rate"] <= 1
    assert client.get("/library", params={"q": "vector databases"}).json()["total"] == 1
    assert client.get("/library", params={"q": "kubernetes pricing zebra"}).json()["total"] == 0
    assert client.get("/library", params={"report_type": "overview"}).json()["total"] == 0
    assert client.get("/library", params={"examples": "true"}).json()["total"] == 0
    assert uuid.UUID(item["run_id"])

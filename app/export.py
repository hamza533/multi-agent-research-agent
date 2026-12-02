"""Report export: Markdown (stored, with source links) and PDF (HTML/CSS → WeasyPrint).

The PDF is rendered from the report's structured body, not by re-parsing Markdown: every citation
is a link to its entry in the numbered source list, and every source links to its URL. All text is
HTML-escaped, so nothing from a web page or the LLM can inject markup.
"""

from datetime import datetime
from html import escape
from typing import Any

from app.models import Report, Run

CSS = """
@page { size: A4; margin: 22mm 20mm 20mm 20mm;
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt sans-serif;
                  color: #64748b; }
  @bottom-left { content: "Scout Research"; font: 8pt sans-serif; color: #64748b; } }
@page :first { @bottom-right { content: none; } @bottom-left { content: none; } }
body { font-family: "DejaVu Serif", Georgia, serif; font-size: 10.5pt; line-height: 1.55;
       color: #1e293b; }
.cover { page-break-after: always; padding-top: 55mm; }
.cover .kicker { font: 600 9pt "DejaVu Sans", sans-serif; letter-spacing: .12em;
                 text-transform: uppercase; color: #3730a3; }
.cover h1 { font-size: 26pt; line-height: 1.2; margin: 6mm 0 8mm; color: #0f172a; }
.cover .meta { font: 9.5pt "DejaVu Sans", sans-serif; color: #475569; line-height: 1.8; }
.cover .stats { margin-top: 12mm; font: 9.5pt "DejaVu Sans", sans-serif; }
.cover .stats span { display: inline-block; margin-right: 8mm; padding: 2mm 4mm;
                     border: 1px solid #c7d2fe; border-radius: 2mm; color: #3730a3; }
.partial { border: 1px solid #f59e0b; background: #fffbeb; padding: 3mm 4mm; margin: 0 0 6mm;
           font: 9.5pt "DejaVu Sans", sans-serif; color: #92400e; }
h2 { font: 700 13pt "DejaVu Sans", sans-serif; color: #0f172a; margin: 8mm 0 3mm;
     border-bottom: 1px solid #e2e8f0; padding-bottom: 1.5mm; }
p { margin: 0 0 3mm; text-align: justify; }
ul { margin: 0 0 3mm 5mm; padding: 0; }
li { margin-bottom: 1.5mm; }
a.cite { font: 7.5pt "DejaVu Sans", sans-serif; vertical-align: super; color: #3730a3;
         text-decoration: none; }
ol.sources { font: 9pt "DejaVu Sans", sans-serif; padding-left: 6mm; }
ol.sources li { margin-bottom: 2mm; }
ol.sources a { color: #3730a3; word-break: break-all; }
.muted { color: #64748b; }
.approval { margin-top: 8mm; font: 9pt "DejaVu Sans", sans-serif; color: #475569; }
"""

REPORT_TYPES = {"overview": "Overview", "comparison": "Comparison", "market_scan": "Market scan"}


def _sentence(s: dict[str, Any]) -> str:
    text = escape(s["text"])
    if not s["cites"]:
        return text
    links = "".join(f'<a class="cite" href="#source-{n}">[{n}]</a>' for n in s["cites"])
    if text and text[-1] in ".!?":
        return f"{text[:-1]}{links}{text[-1]}"
    return f"{text}{links}"


def _date(value: datetime | None) -> str:
    return value.strftime("%-d %B %Y") if value else ""


def report_html(report: Report, run: Run) -> str:
    sources = report.sources or []
    domains = len({s["domain"] for s in sources})
    review = report.review or {}
    claims = review.get("claims") or len(report.claims)
    supported = review.get("supported")
    kind = REPORT_TYPES.get(run.options.get("report_type", ""), "Research")
    parts = [
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>",
        f"<title>{escape(report.title)}</title><style>{CSS}</style></head><body>",
        "<section class='cover'>",
        f"<div class='kicker'>{escape(kind)} report</div>",
        f"<h1>{escape(report.title)}</h1>",
        "<div class='meta'>",
        f"Topic: {escape(run.topic)}<br>",
    ]
    if run.options.get("focus"):
        parts.append(f"Audience: {escape(run.options['focus'])}<br>")
    approved = report.approver.name if report.approver else None
    if report.approved_at:
        parts.append(
            f"Approved {escape(_date(report.approved_at))}"
            f"{' by ' + escape(approved) if approved else ''}<br>"
        )
    parts.append(f"Version {report.version}</div><div class='stats'>")
    parts.append(f"<span>{len(sources)} sources</span><span>{domains} domains</span>")
    if supported is not None and claims:
        parts.append(f"<span>{supported}/{claims} claims supported</span>")
    parts.append("</div></section>")
    if report.is_partial:
        parts.append(
            "<div class='partial'><strong>Partial report.</strong> The run stopped early "
            f"({escape(report.partial_reason or 'a budget limit was reached')}). "
            "It covers only the evidence collected so far and was not fact-checked.</div>"
        )
    for section in report.body or []:
        parts.append(f"<h2>{escape(section['heading'])}</h2>")
        if section.get("kind") == "list":
            parts.append("<ul>")
            parts += [
                f"<li>{' '.join(_sentence(s) for s in item)}</li>" for item in section["paragraphs"]
            ]
            parts.append("</ul>")
        else:
            parts += [
                f"<p>{' '.join(_sentence(s) for s in para)}</p>" for para in section["paragraphs"]
            ]
    parts.append("<h2>Sources</h2><ol class='sources'>")
    for s in sources:
        date = f", {escape(s['published_at'][:10])}" if s.get("published_at") else ""
        parts.append(
            f"<li id='source-{s['number']}'>{escape(s['title'])} "
            f"<span class='muted'>– {escape(s['domain'])}{date}</span><br>"
            f"<a href='{escape(s['url'], quote=True)}'>{escape(s['url'])}</a></li>"
        )
    parts.append("</ol>")
    if report.override_reason:
        parts.append(
            "<p class='approval'>Approved with an override for unsupported claims: "
            f"{escape(report.override_reason)}</p>"
        )
    parts.append("</body></html>")
    return "".join(parts)


def report_pdf(report: Report, run: Run) -> bytes:
    from weasyprint import HTML

    pdf: bytes = HTML(string=report_html(report, run)).write_pdf()
    return pdf


def filename(report: Report, ext: str) -> str:
    base = "".join(ch if ch.isalnum() else "-" for ch in report.title.lower())
    base = "-".join(p for p in base.split("-") if p)[:60] or "report"
    return f"{base}-v{report.version}.{ext}"

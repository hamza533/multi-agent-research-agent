"""Citation mapping (SPEC 7: "citations come from data").

The writer cites evidence with note markers such as `[N12]` (or `[N12, N14]`). This module:
- splits the draft into sentences and attaches markers to the sentence they follow,
- keeps only markers that resolve to a note of the same run; the others are dropped and counted,
- turns each sentence with markers into a claim (`c1`, `c2`, …); a claim whose markers were all
  invalid is marked unsupported straight away,
- numbers sources by first citation and renders the Markdown export with working links plus a
  numbered source list, and a structured `body` the UI and the PDF render claim by claim.
"""

import re
from dataclasses import dataclass, field
from typing import Any

MARKER = re.compile(r"\[\s*(N\d+(?:\s*[,;]\s*N?\d+)*)\s*\]", re.IGNORECASE)
_NUM = re.compile(r"\d+")
_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[\[A-Z0-9\"“(])")
_LEADING = re.compile(r"^(\s*\[\s*N\d+[^\]]*\]\s*)+", re.IGNORECASE)
_MARKERS_ONLY = re.compile(r"^(\s*\[[^\]]*\]\s*)+[.!?]?\s*$")


@dataclass
class NoteRef:
    num: int
    sub_question_id: str
    source_id: int
    url: str
    title: str
    domain: str
    published_at: str | None
    quote: str


@dataclass
class Built:
    title: str
    markdown: str
    body: list[dict[str, Any]]
    claims: list[dict[str, Any]]
    citations: dict[str, list[int]]
    sources: list[dict[str, Any]]
    dropped: int = 0
    claims_by_id: dict[str, dict[str, Any]] = field(default_factory=dict)


def split_sentences(paragraph: str) -> list[str]:
    parts = [p.strip() for p in _SPLIT.split(paragraph.strip()) if p.strip()]
    merged: list[str] = []
    for part in parts:
        if merged and _MARKERS_ONLY.match(part):
            merged[-1] = f"{merged[-1]} {part}".strip()
            continue
        lead = _LEADING.match(part)
        if merged and lead:  # "Fact. [N3] Next fact" – the marker belongs to "Fact."
            merged[-1] = f"{merged[-1]} {lead.group(0).strip()}"
            part = part[lead.end() :].strip()
            if not part:
                continue
        merged.append(part)
    return merged


def markers(sentence: str) -> list[int]:
    nums: list[int] = []
    for group in MARKER.findall(sentence):
        nums.extend(int(n) for n in _NUM.findall(group))
    return nums


def strip_markers(sentence: str) -> str:
    text = MARKER.sub("", sentence)
    text = re.sub(r"\s+([.,;:!?])", r"\1", text)
    return " ".join(text.split())


class Builder:
    def __init__(self, notes: dict[int, NoteRef]) -> None:
        self.notes = notes
        self.claims: list[dict[str, Any]] = []
        self.source_numbers: dict[int, int] = {}  # source_id -> number in the source list
        self.dropped = 0

    def _source_number(self, note: NoteRef) -> int:
        if note.source_id not in self.source_numbers:
            self.source_numbers[note.source_id] = len(self.source_numbers) + 1
        return self.source_numbers[note.source_id]

    def sentence(self, raw: str, section: str) -> dict[str, Any]:
        cited = markers(raw)
        valid = [n for n in dict.fromkeys(cited) if n in self.notes]
        self.dropped += len(cited) - len([n for n in cited if n in self.notes])
        text = strip_markers(raw)
        if not cited:
            return {"text": text, "claim_id": None, "cites": []}
        claim_id = f"c{len(self.claims) + 1}"
        numbers = sorted({self._source_number(self.notes[n]) for n in valid})
        claim: dict[str, Any] = {
            "id": claim_id,
            "section": section,
            "text": text,
            "notes": valid,
            "sources": numbers,
            "support": None,
            "reason": None,
        }
        if not valid:
            claim["support"] = "unsupported"
            claim["reason"] = "Its citation does not match any collected note, so it was removed."
        self.claims.append(claim)
        return {"text": text, "claim_id": claim_id, "cites": numbers}

    def paragraph(self, raw: str, section: str) -> list[dict[str, Any]]:
        return [self.sentence(s, section) for s in split_sentences(raw)]

    def source_list(self) -> list[dict[str, Any]]:
        by_source: dict[int, NoteRef] = {}
        note_nums: dict[int, list[int]] = {}
        for note in self.notes.values():
            if note.source_id in self.source_numbers:
                by_source.setdefault(note.source_id, note)
        for claim in self.claims:
            for num in claim["notes"]:
                sid = self.notes[num].source_id
                note_nums.setdefault(sid, [])
                if num not in note_nums[sid]:
                    note_nums[sid].append(num)
        ordered = sorted(self.source_numbers.items(), key=lambda kv: kv[1])
        return [
            {
                "number": number,
                "source_id": sid,
                "title": by_source[sid].title,
                "url": by_source[sid].url,
                "domain": by_source[sid].domain,
                "published_at": by_source[sid].published_at,
                "notes": sorted(note_nums.get(sid, [])),
            }
            for sid, number in ordered
        ]


def _render_sentence(s: dict[str, Any], sources: dict[int, dict[str, Any]]) -> str:
    if not s["cites"]:
        return str(s["text"])
    links = "".join(f"[[{n}]]({sources[n]['url']})" for n in s["cites"])
    text = s["text"]
    if text and text[-1] in ".!?":
        return f"{text[:-1]} {links}{text[-1]}"
    return f"{text} {links}"


def render_markdown(
    title: str,
    body: list[dict[str, Any]],
    sources: list[dict[str, Any]],
    partial_reason: str | None = None,
) -> str:
    by_number = {s["number"]: s for s in sources}
    lines = [f"# {title}", ""]
    if partial_reason:
        lines += [
            f"> **Partial report.** The run stopped early ({partial_reason}). Sections below "
            "cover only the evidence collected so far and were not fact-checked.",
            "",
        ]
    for section in body:
        lines += [f"## {section['heading']}", ""]
        if section.get("kind") == "list":
            for item in section["paragraphs"]:
                lines.append("- " + " ".join(_render_sentence(s, by_number) for s in item))
            lines.append("")
            continue
        for paragraph in section["paragraphs"]:
            lines += [" ".join(_render_sentence(s, by_number) for s in paragraph), ""]
    lines += ["## Sources", ""]
    for s in sources:
        date = f", {s['published_at'][:10]}" if s.get("published_at") else ""
        lines.append(f"{s['number']}. [{s['title']}]({s['url']}) – {s['domain']}{date}")
    lines.append("")
    return "\n".join(lines)


def build(
    draft_title: str,
    sections: list[tuple[str, str, list[str]]],
    notes: dict[int, NoteRef],
    partial_reason: str | None = None,
) -> Built:
    """`sections` = [(heading, kind, paragraphs)] where kind is "text" or "list"."""
    builder = Builder(notes)
    body = []
    for heading, kind, paragraphs in sections:
        body.append(
            {
                "heading": heading,
                "kind": kind,
                "paragraphs": [builder.paragraph(p, heading) for p in paragraphs if p.strip()],
            }
        )
    sources = builder.source_list()
    markdown = render_markdown(draft_title, body, sources, partial_reason)
    citations = {c["id"]: c["notes"] for c in builder.claims}
    return Built(
        title=draft_title,
        markdown=markdown,
        body=body,
        claims=builder.claims,
        citations=citations,
        sources=sources,
        dropped=builder.dropped,
        claims_by_id={c["id"]: c for c in builder.claims},
    )


def citation_validity(claims: list[dict[str, Any]], valid_nums: set[int]) -> float:
    """Share of rendered citations that resolve to a real note of the run (eval metric)."""
    total = sum(len(c["notes"]) for c in claims)
    if total == 0:
        return 1.0
    ok = sum(1 for c in claims for n in c["notes"] if n in valid_nums)
    return ok / total

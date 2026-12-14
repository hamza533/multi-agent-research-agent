"""Researcher agent, one per sub-question (run in parallel by the graph).

Tools: `search` (Tavily search), `extract` (Tavily extract) and `note` (the LLM's structured
answer: one note per piece of evidence). The loop is fixed – search each intent, filter, de-dup
and score the hits, extract the best pages, then take notes – so cost and call counts stay
predictable under the free tier. Every tool call is a traced span and a timeline event.

Rerun-safe: if a crash interrupted this sub-question, its half-written sources and notes for the
same round are deleted first. Finished sub-questions are never rerun (their results are saved in
the checkpoint).
"""

import logging
import time
import uuid
from typing import Any

from sqlalchemy import delete, select, text

from app import budget, events, llm, search, tracing, untrusted
from app.agents.planner import depth_profile
from app.agents.schemas import NotesDraft
from app.db import session_scope
from app.models import Note, Run, Source

log = logging.getLogger(__name__)

SYSTEM = (
    "You are a researcher. From the web pages provided, record short evidence notes that help "
    "answer the sub-question. Each note quotes ONE exact sentence (or part of a sentence) copied "
    "character for character from a page – never paraphrase inside `quote`, never combine "
    "sentences, at most 300 characters – and summarises in one sentence what it shows. Skip pages "
    "that are off-topic, promotional without facts, or unreliable. Prefer specific facts: numbers, "
    "dates, named findings. Record 2-4 notes per useful page.\n" + untrusted.GUARD
)


def _cleanup(run_id: uuid.UUID, sq_id: str, round_: int) -> None:
    with session_scope() as session:
        session.execute(
            delete(Note).where(
                Note.run_id == run_id, Note.sub_question_id == sq_id, Note.round == round_
            )
        )
        session.execute(
            delete(Source).where(
                Source.run_id == run_id, Source.sub_question_id == sq_id, Source.round == round_
            )
        )


def _search_all(
    run_id: str, sq: dict[str, Any], rules: dict[str, Any], per_q: int, exclude: list[str]
) -> list[search.Hit]:
    hits: list[search.Hit] = []
    for query in sq["intents"]:
        budget.check(run_id)
        started = time.monotonic()
        with tracing.tool_span(run_id, "tavily.search", input={"query": query}) as span:
            try:
                found = search.search(query, rules, max_results=per_q + 3, exclude_domains=exclude)
            except search.ToolFailed as exc:
                span.update(level="WARNING", status_message=str(exc))
                events.emit(
                    run_id,
                    "tool.call",
                    {
                        "tool": "search",
                        "sub_question_id": sq["id"],
                        "query": query,
                        "results": 0,
                        "failed": True,
                    },
                )
                continue
            span.update(output={"results": len(found)})
        ms = int((time.monotonic() - started) * 1000)
        budget.record_tool(run_id, "researcher", "search", search.SEARCH_CREDITS, ms)
        events.emit(
            run_id,
            "tool.call",
            {
                "tool": "search",
                "sub_question_id": sq["id"],
                "query": query,
                "results": len(found),
                "ms": ms,
            },
        )
        hits.extend(found)
    return hits


def _select(
    run_uuid: uuid.UUID, hits: list[search.Hit], rules: dict[str, Any], limit: int
) -> list[tuple[search.Hit, str, float]]:
    with session_scope() as session:
        known = set(session.scalars(select(Source.canonical_url).where(Source.run_id == run_uuid)))
    best: dict[str, tuple[search.Hit, str, float]] = {}
    for hit in hits:
        if not search.passes_rules(hit, rules):
            continue
        canonical = search.canonical_url(hit.url)
        if canonical in known:
            continue
        score = search.quality(hit, rules.get("recency_months"))
        if canonical not in best or best[canonical][2] < score:
            best[canonical] = (hit, canonical, score)
    ranked = sorted(best.values(), key=lambda item: item[2], reverse=True)
    # Prefer domain variety: at most two sources per domain for one sub-question.
    chosen: list[tuple[search.Hit, str, float]] = []
    per_domain: dict[str, int] = {}
    for item in ranked:
        domain = search.domain_of(item[0].url)
        if per_domain.get(domain, 0) >= 2:
            continue
        per_domain[domain] = per_domain.get(domain, 0) + 1
        chosen.append(item)
        if len(chosen) >= limit:
            break
    return chosen


def note_numbers(sq_id: str, round_: int, count: int) -> list[int]:
    """Note numbers depend only on the sub-question and round – sq3's notes are 301, 302, … in the
    first round and 1301, 1302, … in the next – never on which parallel researcher finished first.
    That keeps the writer's and reviewer's prompts identical across runs (eval cache replay)."""
    index = int("".join(ch for ch in sq_id if ch.isdigit()) or 0)
    base = round_ * 1000 + index * 100
    return list(range(base + 1, base + 1 + min(count, 99)))


def run_researcher(run_id: str, sq: dict[str, Any], round_: int) -> dict[str, Any]:
    run_uuid = uuid.UUID(run_id)
    with session_scope() as session:
        run = session.get(Run, run_uuid)
        assert run is not None
        options = dict(run.options)
        # Only earlier rounds: what other researchers save in this round depends on timing.
        existing_domains = sorted(
            set(
                session.scalars(
                    select(Source.domain).where(Source.run_id == run_uuid, Source.round < round_)
                )
            )
        )
    rules = dict(options.get("rules") or {})
    _, per_q, _ = depth_profile(options.get("depth", "standard"))
    # Gap-filling rounds look for new domains, which also helps source diversity.
    exclude = existing_domains if round_ > 0 else []
    _cleanup(run_uuid, sq["id"], round_)
    events.emit(
        run_id, "node.started", {"node": "researcher", "sub_question_id": sq["id"], "round": round_}
    )
    started = time.monotonic()
    with tracing.agent_span(run_id, f"researcher:{sq['id']}", input={"question": sq["question"]}):
        hits = _search_all(run_id, sq, rules, per_q, exclude)
        limit = min(per_q, budget.sources_left(run_id))
        if limit <= 0:
            raise budget.BudgetExceeded("source limit reached")
        chosen = _select(run_uuid, hits, rules, limit)

        pages: dict[str, str] = {}
        if chosen:
            budget.check(run_id, new_sources=len(chosen))
            urls = [hit.url for hit, _, _ in chosen]
            t0 = time.monotonic()
            with tracing.tool_span(run_id, "tavily.extract", input={"urls": len(urls)}) as span:
                try:
                    extracted = search.extract(urls)
                except search.ToolFailed as exc:
                    span.update(level="WARNING", status_message=str(exc))
                    extracted = []
                span.update(output={"pages": len(extracted)})
            ms = int((time.monotonic() - t0) * 1000)
            budget.record_tool(
                run_id, "researcher", "extract", search.extract_credits(len(extracted)), ms
            )
            events.emit(
                run_id,
                "tool.call",
                {
                    "tool": "extract",
                    "sub_question_id": sq["id"],
                    "results": len(extracted),
                    "ms": ms,
                },
            )
            pages = {search.canonical_url(p.url): p.text for p in extracted}

        saved: list[tuple[int, Source, str]] = []
        limit_hit = False
        with session_scope() as session:
            # Parallel researchers share the run's source budget and URL set: reserve under a lock.
            session.execute(
                text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": f"sources:{run_uuid}"}
            )
            taken = set(
                session.scalars(select(Source.canonical_url).where(Source.run_id == run_uuid))
            )
            room = budget.sources_left(run_id)
            for hit, canonical, score in chosen:
                page = pages.get(canonical)
                if not page or canonical in taken:
                    continue  # extract failed, or another researcher already has this URL
                if len(saved) >= room:
                    limit_hit = True
                    break
                src = Source(
                    run_id=run_uuid,
                    sub_question_id=sq["id"],
                    canonical_url=canonical,
                    url=hit.url,
                    title=untrusted.clean(hit.title, 300) or search.domain_of(hit.url),
                    domain=search.domain_of(hit.url),
                    published_at=hit.published_at,
                    quality_score=score,
                    round=round_,
                )
                session.add(src)
                session.flush()
                saved.append((src.id, src, page))
        for sid, src, _ in saved:
            events.emit(
                run_id,
                "source.added",
                {
                    "source_id": sid,
                    "sub_question_id": sq["id"],
                    "domain": src.domain,
                    "title": src.title[:120],
                    "quality": src.quality_score,
                },
            )

        notes_saved = 0
        if saved:
            # Sources are numbered 1..n inside this prompt (not by database ID), so the prompt
            # doesn't depend on what other researchers saved first.
            local = {i: (sid, src, page) for i, (sid, src, page) in enumerate(saved, start=1)}
            wrapped = "\n\n".join(
                untrusted.wrap(i, src.domain, src.title, page)
                for i, (_, src, page) in local.items()
            )
            draft = llm.structured(
                NotesDraft,
                agent="researcher",
                run_id=run_id,
                system=SYSTEM,
                prompt=f"Sub-question: {sq['question']}\n\nPages:\n{wrapped}",
                mock={
                    "sub_question": sq,
                    "sources": [{"id": i, "text": page} for i, (_, _, page) in local.items()],
                },
            )
            accepted = []
            for note in draft.notes:
                entry = local.get(note.source_id)
                quote = " ".join(note.quote.split())
                # The quote must be real text from that page, or the note is dropped.
                if (
                    entry is None
                    or len(quote) > 300
                    or not untrusted.quote_in_text(quote, entry[2])
                ):
                    continue
                accepted.append(note.model_copy(update={"quote": quote, "source_id": entry[0]}))
            accepted = accepted[:99]
            numbers = note_numbers(sq["id"], round_, len(accepted))
            with session_scope() as session:
                for num, note in zip(numbers, accepted, strict=True):
                    session.add(
                        Note(
                            run_id=run_uuid,
                            num=num,
                            sub_question_id=sq["id"],
                            source_id=note.source_id,
                            quote=note.quote,
                            summary=untrusted.clean(note.summary, 500),
                            relevance=note.relevance,
                            round=round_,
                        )
                    )
            for num, note in zip(numbers, accepted, strict=True):
                events.emit(
                    run_id,
                    "note.added",
                    {"note_num": num, "sub_question_id": sq["id"], "source_id": note.source_id},
                )
            notes_saved = len(accepted)
            dropped = len(draft.notes) - len(accepted)
            if dropped:
                log.info(
                    "notes dropped (quote not in page)",
                    extra={"run_id": run_id, "dropped": dropped},
                )

    if limit_hit:
        raise budget.BudgetExceeded(f"source limit ({budget.max_sources(run_id)}) reached")
    status = "done" if notes_saved else "gap"
    if status == "gap":
        events.emit(
            run_id,
            "research.gap",
            {
                "sub_question_id": sq["id"],
                "reason": "no usable sources" if not saved else "no evidence found in the sources",
            },
        )
    events.emit(
        run_id,
        "node.finished",
        {
            "node": "researcher",
            "sub_question_id": sq["id"],
            "round": round_,
            "sources": len(saved),
            "notes": notes_saved,
            "ms": int((time.monotonic() - started) * 1000),
        },
    )
    return {"status": status, "sources": len(saved), "notes": notes_saved, "round": round_}

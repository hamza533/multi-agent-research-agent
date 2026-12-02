"use client";

import { ExternalLink, Quote } from "lucide-react";

import { SupportBadge } from "@/components/common";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { formatDate } from "@/lib/format";
import type { Claim, Note, Report, ReportSource, Sentence } from "@/lib/types";
import { cn } from "@/lib/utils";

function Citation({
  number,
  source,
  quotes,
}: {
  number: number;
  source: ReportSource | undefined;
  quotes: Note[];
}) {
  return (
    <HoverCard openDelay={120} closeDelay={80}>
      <HoverCardTrigger asChild>
        <a
          href={source ? `#source-${number}` : undefined}
          className="mx-[1px] align-super font-sans text-[11px] font-semibold text-primary-container no-underline hover:underline"
          data-testid="citation"
        >
          [{number}]
        </a>
      </HoverCardTrigger>
      {source && (
        <HoverCardContent className="w-96" side="top">
          <div className="mb-space-sm flex items-center gap-2 text-[11px] font-semibold text-emerald-700">
            <Quote className="h-3.5 w-3.5" /> Source {number} · exact quote
          </div>
          <p className="font-semibold leading-snug">{source.title}</p>
          <p className="mt-0.5 font-mono text-[11px] text-on-surface-variant">
            {source.domain}
            {source.published_at ? ` · ${formatDate(source.published_at)}` : ""}
          </p>
          {quotes.map((n) => (
            <blockquote
              key={n.num}
              className="mt-space-sm border-l-2 border-emerald-300 bg-emerald-50/60 px-space-sm py-1 font-serif text-[14px] italic leading-snug text-slate-800"
            >
              “{n.quote}”
              <span className="ml-1 font-sans text-[10px] not-italic text-outline">N{n.num}</span>
            </blockquote>
          ))}
          <a
            href={source.url}
            target="_blank"
            rel="noreferrer noopener"
            className="mt-space-sm inline-flex items-center gap-1 text-[12px] text-primary-container hover:underline"
          >
            Open source <ExternalLink className="h-3 w-3" />
          </a>
        </HoverCardContent>
      )}
    </HoverCard>
  );
}

function SentenceView({
  s,
  claim,
  sources,
  notesByNum,
  focused,
  onFocusClaim,
}: {
  s: Sentence;
  claim: Claim | undefined;
  sources: Map<number, ReportSource>;
  notesByNum: Map<number, Note>;
  focused: boolean;
  onFocusClaim?: (id: string) => void;
}) {
  const cites = s.cites.map((n) => {
    const source = sources.get(n);
    const quotes = (claim?.notes ?? [])
      .map((num) => notesByNum.get(num))
      .filter((note): note is Note => !!note && !!source && note.source_id === source.source_id);
    return <Citation key={n} number={n} source={source} quotes={quotes} />;
  });
  if (!claim) {
    return (
      <>
        {s.text}
        {cites}{" "}
      </>
    );
  }
  const text = s.text.replace(/[.!?]$/, "");
  const end = s.text.slice(text.length);
  return (
    <>
      <span
        id={`claim-${claim.id}`}
        className={cn(
          "claim cursor-pointer",
          `claim-${claim.support ?? "null"}`,
          focused && "claim-focus",
        )}
        data-support={claim.support ?? "none"}
        onClick={() => onFocusClaim?.(claim.id)}
        title={claim.reason ?? undefined}
      >
        {text}
      </span>
      {cites}
      {end}{" "}
    </>
  );
}

export function ReportView({
  report,
  notes,
  focusedClaim,
  onFocusClaim,
}: {
  report: Report;
  notes: Note[];
  focusedClaim?: string | null;
  onFocusClaim?: (id: string) => void;
}) {
  const sources = new Map(report.sources.map((s) => [s.number, s]));
  const notesByNum = new Map(notes.map((n) => [n.num, n]));
  const claims = new Map(report.claims.map((c) => [c.id, c]));
  const sentences = (para: Sentence[]) =>
    para.map((s, i) => (
      <SentenceView
        key={i}
        s={s}
        claim={s.claim_id ? claims.get(s.claim_id) : undefined}
        sources={sources}
        notesByNum={notesByNum}
        focused={!!s.claim_id && s.claim_id === focusedClaim}
        onFocusClaim={onFocusClaim}
      />
    ));
  return (
    <article className="report-prose" data-testid="report-body">
      <h1 className="mb-space-sm font-serif text-[30px] font-medium leading-tight text-on-surface">
        {report.title}
      </h1>
      <p className="mb-space-xl font-sans text-[12px] text-on-surface-variant">
        Version {report.version} · {report.sources.length} sources ·{" "}
        {new Set(report.sources.map((s) => s.domain)).size} domains
        {report.approved_by_name ? ` · approved by ${report.approved_by_name}` : ""}
      </p>
      {report.is_partial && (
        <div className="mb-space-lg rounded-lg border border-amber-300 bg-amber-50 px-space-md py-space-sm font-sans text-body-sm text-amber-900">
          <strong>Partial report.</strong> The run stopped early ({report.partial_reason}). It lists
          the evidence collected so far and was not drafted or fact-checked by the agents.
        </div>
      )}
      {report.body.map((section, si) => (
        <section key={si}>
          <h2>{section.heading}</h2>
          {section.kind === "list" ? (
            <ul className="mb-4 list-disc space-y-2 pl-5">
              {section.paragraphs.map((item, i) => (
                <li key={i}>{sentences(item)}</li>
              ))}
            </ul>
          ) : (
            section.paragraphs.map((para, i) => <p key={i}>{sentences(para)}</p>)
          )}
        </section>
      ))}
      <h2>Sources</h2>
      <ol className="space-y-2 pl-5 font-sans text-[13px] leading-snug">
        {report.sources.map((s) => (
          <li key={s.number} id={`source-${s.number}`} value={s.number}>
            <a
              href={s.url}
              target="_blank"
              rel="noreferrer noopener"
              className="text-primary-container hover:underline"
            >
              {s.title}
            </a>{" "}
            <span className="text-on-surface-variant">
              – {s.domain}
              {s.published_at ? `, ${formatDate(s.published_at)}` : ""}
            </span>
          </li>
        ))}
      </ol>
    </article>
  );
}

export function ClaimCard({
  claim,
  onClick,
  active,
}: {
  claim: Claim;
  onClick: () => void;
  active: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full rounded-lg border bg-white p-space-md text-left transition-colors hover:border-indigo-200",
        active ? "border-indigo-300 ring-1 ring-indigo-200" : "border-outline-variant",
      )}
      data-testid="claim-card"
      data-support={claim.support ?? "none"}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] text-outline">
          Claim {claim.id.slice(1)} · {claim.section}
        </span>
        <SupportBadge support={claim.support} />
      </div>
      <p className="line-clamp-3 font-serif text-[14px] leading-snug">“{claim.text}”</p>
      {claim.reason && claim.support !== "supported" && (
        <p className="mt-1.5 rounded bg-surface-container-low px-2 py-1 text-[12px] text-on-surface-variant">
          Reviewer: {claim.reason}
        </p>
      )}
    </button>
  );
}

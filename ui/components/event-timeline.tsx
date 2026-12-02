"use client";

import { useMemo, useState } from "react";

import { formatTime } from "@/lib/format";
import type { RunEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | "tools" | "sources" | "agents" | "review";

const GROUP: Record<string, Filter> = {
  "tool.call": "tools",
  "source.added": "sources",
  "note.added": "sources",
  "research.gap": "sources",
  "node.started": "agents",
  "node.finished": "agents",
  "node.queued": "agents",
  "plan.ready": "agents",
  "report.draft": "agents",
  "review.result": "review",
  "checkpoint.waiting": "review",
  "checkpoint.resolved": "review",
};

const TONE: Record<string, string> = {
  "tool.call": "border-l-sky-400",
  "source.added": "border-l-emerald-400",
  "note.added": "border-l-emerald-300",
  "research.gap": "border-l-amber-400",
  "review.result": "border-l-indigo-500",
  "checkpoint.waiting": "border-l-amber-500",
  "checkpoint.resolved": "border-l-indigo-400",
  "report.draft": "border-l-violet-400",
  "run.partial": "border-l-amber-500",
  error: "border-l-rose-500",
};

const NODE_LABEL: Record<string, string> = {
  planner: "Planner",
  researcher: "Researcher",
  writer: "Writer",
  reviewer: "Reviewer",
  finalize: "Run",
};

/** One line of plain language per event. */
export function describe(
  e: RunEvent,
  sqIndex: Record<string, number>,
): { who: string; what: string } {
  const p = e.payload as Record<string, string | number | boolean | undefined>;
  const sq = p.sub_question_id ? `Researcher ${sqIndex[String(p.sub_question_id)] ?? "?"}` : "";
  switch (e.type) {
    case "tool.call":
      return {
        who: sq || "Researcher",
        what:
          p.tool === "search"
            ? `searched “${p.query}” · ${p.results} results${p.failed ? " (failed, skipped)" : ""}`
            : `read ${p.results} page${p.results === 1 ? "" : "s"}`,
      };
    case "source.added":
      return {
        who: "Source added",
        what: `${p.domain} · quality ${Number(p.quality).toFixed(2)} · ${p.title}`,
      };
    case "note.added":
      return { who: sq || "Note", what: `note N${p.note_num} added with a verbatim quote` };
    case "research.gap":
      return { who: sq || "Research gap", what: `no usable evidence (${p.reason})` };
    case "node.queued":
      return { who: sq, what: "queued for a free research slot" };
    case "node.started":
      return {
        who: p.node === "researcher" ? sq : (NODE_LABEL[String(p.node)] ?? String(p.node)),
        what:
          p.node === "researcher" && Number(p.round) > 0
            ? "started a gap-filling round"
            : "started",
      };
    case "node.finished":
      if (p.node === "researcher")
        return {
          who: sq,
          what: p.stopped
            ? `stopped: ${p.stopped}`
            : `finished · ${p.sources} sources · ${p.notes} notes`,
        };
      if (p.node === "reviewer") return { who: "Reviewer", what: "finished the review" };
      if (p.node === "finalize") return { who: "Run", what: `finished · ${p.outcome}` };
      return { who: NODE_LABEL[String(p.node)] ?? String(p.node), what: "finished" };
    case "plan.ready":
      return { who: "Planner", what: `plan ready · ${p.sub_questions} sub-questions` };
    case "plan.edited":
      return { who: "Plan", what: `edited by ${p.by} (v${p.version})` };
    case "report.draft":
      return {
        who: "Writer",
        what: `draft v${p.version} · ${p.claims} claims${Number(p.dropped_citations) ? ` · ${p.dropped_citations} invalid citation(s) removed` : ""}`,
      };
    case "review.result": {
      const route =
        p.route === "writer"
          ? "sent back to the writer"
          : p.route === "research"
            ? "sent back to research"
            : "passed to human review";
      return {
        who: "Reviewer",
        what: `v${p.version}: ${p.supported} supported, ${p.partial} partial, ${p.unsupported} unsupported · coverage ${p.coverage} · ${p.distinct_domains} domains → ${route}`,
      };
    }
    case "checkpoint.waiting":
      return {
        who: "Checkpoint",
        what: p.checkpoint === "plan" ? "plan waiting for approval" : "report waiting for approval",
      };
    case "checkpoint.resolved":
      return {
        who: "Checkpoint",
        what: `${p.checkpoint}: ${String(p.decision).replace("_", " ")}`,
      };
    case "run.status":
      return { who: "Run", what: `status → ${String(p.status).replaceAll("_", " ")}` };
    case "run.resumed":
      return { who: "Run", what: "resumed from its last checkpoint" };
    case "run.partial":
      return { who: "Budget", what: `run stopped early: ${p.reason}` };
    case "error":
      return { who: "Error", what: String(p.reason ?? "something went wrong") };
    default:
      return { who: e.type, what: "" };
  }
}

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "tools", label: "Tool calls" },
  { id: "sources", label: "Sources & notes" },
  { id: "agents", label: "Agents" },
  { id: "review", label: "Review" },
];

export function EventTimeline({
  events,
  sqIndex,
  className,
  maxHeight = "70vh",
}: {
  events: RunEvent[];
  sqIndex: Record<string, number>;
  className?: string;
  maxHeight?: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: events.length,
      tools: 0,
      sources: 0,
      agents: 0,
      review: 0,
    };
    for (const e of events) {
      const g = GROUP[e.type];
      if (g) c[g] += 1;
    }
    return c;
  }, [events]);
  const shown = useMemo(
    () => [...events].reverse().filter((e) => filter === "all" || GROUP[e.type] === filter),
    [events, filter],
  );
  return (
    <div className={className}>
      <div className="mb-space-sm flex flex-wrap gap-1" role="tablist" aria-label="Filter events">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              "rounded-md px-2 py-1 text-[12px]",
              filter === f.id
                ? "bg-primary-container font-semibold text-white"
                : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high",
            )}
          >
            {f.label} ({counts[f.id]})
          </button>
        ))}
      </div>
      <ol
        className="space-y-1.5 overflow-y-auto pr-1"
        style={{ maxHeight }}
        data-testid="event-timeline"
      >
        {shown.length === 0 && (
          <li className="py-6 text-center text-body-sm text-on-surface-variant">No events yet.</li>
        )}
        {shown.map((e) => {
          const { who, what } = describe(e, sqIndex);
          return (
            <li
              key={e.seq}
              className={cn(
                "rounded-lg border border-l-4 border-outline-variant bg-white px-space-md py-2",
                TONE[e.type] ?? "border-l-slate-300",
              )}
              data-event={e.type}
            >
              <div className="flex items-baseline justify-between gap-space-sm">
                <span className="text-[12px] font-semibold text-on-surface">{who}</span>
                <span className="font-mono text-[10.5px] text-outline">{formatTime(e.ts)}</span>
              </div>
              <p className="mt-0.5 break-words text-[12.5px] leading-snug text-on-surface-variant">
                {what}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

"use client";

import {
  Bot,
  Check,
  CircleAlert,
  Clock3,
  FileSearch,
  Loader2,
  PenLine,
  Repeat2,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import type { RunDetail, RunEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

export type NodeState = "idle" | "queued" | "active" | "done" | "warn" | "waiting";

export interface GraphState {
  planner: NodeState;
  planApproval: NodeState;
  researchers: { id: string; question: string; state: NodeState; sources: number; notes: number }[];
  writer: NodeState;
  writerVersion: number;
  reviewer: NodeState;
  reviewLoop: number;
  maxLoops: number;
  lastRoute: string | null;
  human: NodeState;
}

/** Fold the event stream into the state of each node in the graph. */
export function deriveGraph(run: RunDetail, events: RunEvent[]): GraphState {
  const questions = run.plan?.sub_questions ?? [];
  const researchers = new Map(
    questions.map((q) => [
      q.id,
      { id: q.id, question: q.question, state: "idle" as NodeState, sources: 0, notes: 0 },
    ]),
  );
  const g: GraphState = {
    planner: "active",
    planApproval: "idle",
    researchers: [],
    writer: "idle",
    writerVersion: 0,
    reviewer: "idle",
    reviewLoop: 0,
    maxLoops: run.budgets.max_revision_loops,
    lastRoute: null,
    human: "idle",
  };
  for (const e of events) {
    const p = e.payload as Record<string, unknown>;
    const node = p.node as string | undefined;
    const sq = p.sub_question_id as string | undefined;
    const r = sq ? researchers.get(sq) : undefined;
    switch (e.type) {
      case "plan.ready":
        g.planner = "done";
        g.planApproval = "waiting";
        break;
      case "checkpoint.waiting":
        if (p.checkpoint === "plan") g.planApproval = "waiting";
        if (p.checkpoint === "report") {
          g.human = "waiting";
          g.reviewer = "done";
          g.writer = "done";
        }
        break;
      case "checkpoint.resolved":
        if (p.checkpoint === "plan") g.planApproval = "done";
        if (p.checkpoint === "report") g.human = p.decision === "request_changes" ? "idle" : "done";
        break;
      case "node.queued":
        if (r && r.state !== "done") r.state = "queued";
        break;
      case "node.started":
        if (node === "researcher" && r) r.state = "active";
        if (node === "writer") {
          g.writer = "active";
          g.reviewer = g.reviewer === "active" ? "done" : g.reviewer;
        }
        if (node === "reviewer") {
          g.reviewer = "active";
          g.writer = "done";
        }
        break;
      case "node.finished":
        if (node === "researcher" && r) {
          r.state = p.stopped ? "warn" : r.state === "warn" ? "warn" : "done";
          r.sources += Number(p.sources ?? 0);
          r.notes += Number(p.notes ?? 0);
        }
        if (node === "writer") g.writer = "done";
        if (node === "reviewer") g.reviewer = "done";
        break;
      case "research.gap":
        if (r) r.state = "warn";
        break;
      case "report.draft":
        g.writerVersion = Number(p.version ?? g.writerVersion);
        break;
      case "review.result":
        g.lastRoute = String(p.route ?? "");
        if (p.route !== "human") g.reviewLoop = Number(p.loop ?? g.reviewLoop);
        if (p.route === "writer") g.writer = "queued";
        break;
    }
  }
  if (run.status !== "planning" && g.planner === "active") g.planner = "done";
  if (["researching", "writing", "reviewing"].includes(run.status)) g.planApproval = "done";
  g.researchers = [...researchers.values()];
  return g;
}

const STATE_STYLE: Record<NodeState, string> = {
  idle: "border-outline-variant bg-white text-on-surface-variant",
  queued: "border-dashed border-outline-variant bg-surface-container-low text-on-surface-variant",
  active: "border-indigo-400 bg-indigo-50 text-indigo-900 shadow-glow",
  done: "border-emerald-200 bg-white text-on-surface",
  warn: "border-amber-300 bg-amber-50 text-amber-900",
  waiting: "border-amber-400 bg-amber-50 text-amber-900 shadow-[0_0_0_3px_rgba(251,191,36,0.25)]",
};

function StateIcon({ state }: { state: NodeState }) {
  if (state === "done") return <Check className="h-3.5 w-3.5 text-emerald-600" />;
  if (state === "active") return <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />;
  if (state === "queued") return <Clock3 className="h-3.5 w-3.5" />;
  if (state === "warn") return <CircleAlert className="h-3.5 w-3.5 text-amber-600" />;
  if (state === "waiting") return <UserCheck className="h-3.5 w-3.5 text-amber-700" />;
  return null;
}

const STATE_LABEL: Record<NodeState, string> = {
  idle: "Not started",
  queued: "Queued",
  active: "Working",
  done: "Done",
  warn: "Gap",
  waiting: "Waiting for you",
};

function Node({
  icon,
  title,
  subtitle,
  state,
  className,
  testId,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: React.ReactNode;
  state: NodeState;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-space-md py-space-sm transition-all",
        STATE_STYLE[state],
        className,
      )}
      data-testid={testId}
      data-state={state}
    >
      <div className="flex items-center gap-space-sm">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/80 ring-1 ring-black/5 [&_svg]:h-3.5 [&_svg]:w-3.5">
          {icon}
        </span>
        <span className="min-w-0 flex-1 truncate text-body-sm font-semibold">{title}</span>
        <StateIcon state={state} />
      </div>
      {subtitle && (
        <div className="mt-1 pl-8 text-[11.5px] text-on-surface-variant">{subtitle}</div>
      )}
    </div>
  );
}

function Connector({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-1 pl-5">
      <span className="h-5 w-px bg-outline-variant" />
      {label && (
        <span className="font-mono text-[10px] uppercase tracking-wider text-outline">{label}</span>
      )}
    </div>
  );
}

export function RunGraph({ graph, concurrency }: { graph: GraphState; concurrency: number }) {
  const activeCount = graph.researchers.filter((r) => r.state === "active").length;
  const queuedCount = graph.researchers.filter((r) => r.state === "queued").length;
  return (
    <div className="flex flex-col" aria-label="Agent graph">
      <Node
        icon={<Bot />}
        title="Planner"
        subtitle="Sub-questions, outline, estimate"
        state={graph.planner}
      />
      <Connector />
      <Node
        icon={<UserCheck />}
        title="Checkpoint 1 · plan approval"
        state={graph.planApproval}
        subtitle={STATE_LABEL[graph.planApproval]}
      />
      <Connector label={`fan-out · concurrency ${concurrency}`} />
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/30 p-space-sm">
        <div className="mb-space-sm flex items-center justify-between px-1">
          <span className="text-[12px] font-semibold text-indigo-900">Parallel researchers</span>
          <span className="font-mono text-[10.5px] text-on-surface-variant">
            {activeCount} active · {queuedCount} queued
          </span>
        </div>
        <div className="grid gap-space-xs sm:grid-cols-2">
          {graph.researchers.map((r, i) => (
            <Node
              key={r.id}
              icon={<FileSearch />}
              title={`Researcher ${i + 1}`}
              state={r.state}
              testId={`researcher-${r.id}`}
              subtitle={
                <span className="block">
                  <span className="line-clamp-1">{r.question}</span>
                  <span className="font-mono">
                    {STATE_LABEL[r.state]} · {r.sources} sources · {r.notes} notes
                  </span>
                </span>
              }
            />
          ))}
        </div>
      </div>
      <Connector label="notes only" />
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-space-sm">
        <Node
          icon={<PenLine />}
          title="Writer"
          state={graph.writer}
          subtitle={graph.writerVersion ? `Draft v${graph.writerVersion}` : "Waiting for notes"}
        />
        <div className="flex flex-col items-center text-indigo-500" title="Revision loop">
          <Repeat2 className="h-4 w-4" />
          <span className="font-mono text-[10px]">
            {graph.reviewLoop}/{graph.maxLoops}
          </span>
        </div>
        <Node
          icon={<ShieldCheck />}
          title="Reviewer"
          state={graph.reviewer}
          subtitle={
            graph.lastRoute === "writer"
              ? "Sent back to the writer"
              : graph.lastRoute === "research"
                ? "Sent back to research"
                : graph.lastRoute === "human"
                  ? "Passed to the human"
                  : "Claim check, coverage, diversity"
          }
        />
      </div>
      <Connector />
      <Node
        icon={<UserCheck />}
        title="Checkpoint 2 · report approval"
        state={graph.human}
        subtitle={STATE_LABEL[graph.human]}
        testId="human-node"
      />
    </div>
  );
}

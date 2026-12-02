"use client";

import { ArrowLeft, Bot, ExternalLink, FileSearch, PenLine, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { ErrorNote, Kicker, LoadingBlock, StatusPill } from "@/components/common";
import { EventTimeline } from "@/components/event-timeline";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { runs } from "@/lib/api";
import {
  formatDateTime,
  formatDuration,
  formatTokens,
  formatUsd,
  REPORT_TYPE_LABEL,
  runHref,
} from "@/lib/format";
import { useRun } from "@/lib/hooks";
import type { RunEvent } from "@/lib/types";

const AGENT = {
  planner: { label: "Planner", icon: <Bot />, blurb: "Sub-questions, outline and estimate" },
  researcher: {
    label: "Researchers",
    icon: <FileSearch />,
    blurb: "Tavily search + extract, verbatim notes",
  },
  writer: { label: "Writer", icon: <PenLine />, blurb: "Report drafted from notes only" },
  reviewer: {
    label: "Reviewer",
    icon: <ShieldCheck />,
    blurb: "Claim checks, coverage, diversity",
  },
} as const;

function Budget({
  label,
  used,
  limit,
  fmt,
}: {
  label: string;
  used: number;
  limit: number;
  fmt: (n: number) => string;
}) {
  const pctUsed = limit > 0 ? (used / limit) * 100 : 0;
  return (
    <div className="rounded-xl border border-outline-variant bg-white p-space-lg">
      <Kicker>{label}</Kicker>
      <p className="mt-space-sm font-mono text-data-mono-lg font-semibold">
        {fmt(used)} <span className="text-body-sm font-normal text-outline">/ {fmt(limit)}</span>
      </p>
      <Progress
        className="mt-space-sm"
        value={pctUsed}
        tone={pctUsed >= 100 ? "danger" : pctUsed > 75 ? "warning" : "primary"}
        label={`${label} used`}
      />
      <p className="mt-1 text-[11px] text-on-surface-variant">{Math.round(pctUsed)}% of budget</p>
    </div>
  );
}

export default function RunDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { run, error } = useRun(id);
  const [events, setEvents] = useState<RunEvent[]>([]);
  useEffect(() => {
    runs
      .events(id)
      .then(setEvents)
      .catch(() => undefined);
  }, [id]);
  const sqIndex = useMemo(
    () => Object.fromEntries((run?.plan?.sub_questions ?? []).map((q, i) => [q.id, i + 1])),
    [run?.plan],
  );

  if (error) return <ErrorNote message={error} />;
  if (!run) return <LoadingBlock />;

  const totalCost = run.usage_by_agent.reduce((a, u) => a + Number(u.cost_usd), 0) || 1;
  const order = ["planner", "researcher", "writer", "reviewer"];
  const usage = [...run.usage_by_agent].sort(
    (a, b) => order.indexOf(a.agent) - order.indexOf(b.agent),
  );
  return (
    <div>
      <Link
        href={runHref(id, run.status)}
        className="mb-space-md inline-flex items-center gap-1 text-body-sm text-on-surface-variant hover:text-on-surface"
      >
        <ArrowLeft className="h-4 w-4" /> Back to the run
      </Link>
      <div className="mb-space-lg flex flex-wrap items-start justify-between gap-space-md">
        <div className="max-w-3xl">
          <Kicker className="mb-space-sm">Run detail & cost telemetry</Kicker>
          <h1 className="font-serif text-headline-xl font-medium">{run.topic}</h1>
          <div className="mt-space-sm flex flex-wrap items-center gap-space-md text-body-sm text-on-surface-variant">
            <StatusPill status={run.status} />
            <span>Active time {formatDuration(run.active_seconds)}</span>
            <span>Started {formatDateTime(run.created_at)}</span>
            {run.finished_at && <span>Finished {formatDateTime(run.finished_at)}</span>}
            <span>
              {REPORT_TYPE_LABEL[run.report_type]} · {run.depth}
            </span>
          </div>
        </div>
        {run.trace_url ? (
          <Button asChild>
            <a href={run.trace_url} target="_blank" rel="noreferrer" data-testid="trace-link">
              Open full trace in Langfuse <ExternalLink />
            </a>
          </Button>
        ) : (
          <p className="max-w-xs text-body-sm text-on-surface-variant">
            Tracing is off on this server (no Langfuse keys), so there is no trace link.
          </p>
        )}
      </div>

      <div className="mb-space-xl grid grid-cols-2 gap-space-md lg:grid-cols-4">
        <Budget
          label="Cost"
          used={Number(run.est_cost_usd)}
          limit={Number(run.budgets.max_cost_usd)}
          fmt={(n) => formatUsd(n)}
        />
        <Budget
          label="Tokens"
          used={run.tokens_in + run.tokens_out}
          limit={run.budgets.max_tokens}
          fmt={formatTokens}
        />
        <Budget
          label="Time"
          used={run.active_seconds}
          limit={run.budgets.max_minutes * 60}
          fmt={formatDuration}
        />
        <Budget
          label="Sources"
          used={run.sources}
          limit={run.budgets.max_sources}
          fmt={(n) => String(n)}
        />
      </div>

      <div className="grid gap-space-xl lg:grid-cols-[minmax(0,1fr)_420px]">
        <section className="space-y-space-lg">
          <div className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
            <Kicker className="mb-1">Per-agent breakdown</Kicker>
            <h2 className="mb-space-md font-serif text-headline-md">Agent resource consumption</h2>
            <div className="mb-space-md flex h-2 overflow-hidden rounded-full bg-surface-container">
              {usage.map((u, i) => (
                <div
                  key={u.agent}
                  className={
                    ["bg-indigo-800", "bg-indigo-500", "bg-emerald-500", "bg-amber-400"][i % 4]
                  }
                  style={{ width: `${(Number(u.cost_usd) / totalCost) * 100}%` }}
                  title={`${u.agent}: ${formatUsd(u.cost_usd, 4)}`}
                />
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-body-sm" data-testid="agent-table">
                <thead>
                  <tr className="border-b border-outline-variant text-left text-[11px] uppercase tracking-wider text-on-surface-variant">
                    <th className="py-2 font-medium">Agent / tool</th>
                    <th className="py-2 text-right font-medium">Calls</th>
                    <th className="py-2 text-right font-medium">Tokens</th>
                    <th className="py-2 text-right font-medium">Cost</th>
                    <th className="py-2 text-right font-medium">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.map((u) => {
                    const meta = AGENT[u.agent as keyof typeof AGENT];
                    return (
                      <tr key={u.agent} className="border-b border-outline-variant/60">
                        <td className="py-2.5">
                          <span className="flex items-center gap-2 font-medium [&_svg]:h-4 [&_svg]:w-4">
                            {meta?.icon}
                            {meta?.label ?? u.agent}
                          </span>
                          {meta && (
                            <span className="block pl-6 text-[11.5px] text-on-surface-variant">
                              {meta.blurb}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right font-mono">{u.calls}</td>
                        <td className="py-2.5 text-right font-mono">{formatTokens(u.tokens)}</td>
                        <td className="py-2.5 text-right font-mono">{formatUsd(u.cost_usd, 4)}</td>
                        <td className="py-2.5 text-right font-mono">
                          {formatDuration(u.ms / 1000)}
                        </td>
                      </tr>
                    );
                  })}
                  {usage.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-on-surface-variant">
                        No usage recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-space-md text-[12px] text-on-surface-variant">
              Tool calls: {run.search_calls} searches, {run.extract_calls} page extractions. LLM
              calls: {run.llm_calls}. Costs use paid-tier list prices (Gemini Flash tokens, Tavily
              credits), even on the free tier.
            </p>
          </div>

          <div className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
            <Kicker className="mb-space-md">Provenance</Kicker>
            <dl className="grid gap-y-1.5 text-body-sm sm:grid-cols-[180px_1fr]">
              <dt className="text-on-surface-variant">Run ID</dt>
              <dd className="font-mono text-[12px]">{run.id}</dd>
              <dt className="text-on-surface-variant">Graph version</dt>
              <dd className="font-mono text-[12px]">v{run.graph_version}</dd>
              <dt className="text-on-surface-variant">Plan version</dt>
              <dd className="font-mono text-[12px]">{run.plan ? `v${run.plan.version}` : "–"}</dd>
              <dt className="text-on-surface-variant">Report versions</dt>
              <dd className="font-mono text-[12px]">{run.latest_report_version ?? "–"}</dd>
              <dt className="text-on-surface-variant">Started by</dt>
              <dd>{run.created_by ?? "–"}</dd>
            </dl>
          </div>
        </section>

        <section className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
          <h2 className="mb-space-md font-semibold">Event log</h2>
          <EventTimeline events={events} sqIndex={sqIndex} maxHeight="80vh" />
        </section>
      </div>
    </div>
  );
}

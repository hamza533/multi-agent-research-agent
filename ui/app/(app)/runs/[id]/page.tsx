"use client";

import { ArrowRight, BarChart3, ExternalLink, Radio } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";

import {
  ErrorNote,
  Kicker,
  LoadingBlock,
  StatusPill,
  StepIndicator,
  stepFor,
} from "@/components/common";
import { EventTimeline } from "@/components/event-timeline";
import { deriveGraph, RunGraph } from "@/components/run-graph";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  ACTIVE_STATUSES,
  formatDuration,
  formatTokens,
  formatUsd,
  REPORT_TYPE_LABEL,
} from "@/lib/format";
import { useInterval, useRun, useRunEvents } from "@/lib/hooks";

export default function LiveRunPage() {
  const { id } = useParams<{ id: string }>();
  const { events, connected } = useRunEvents(id);
  const lastStatus = [...events].reverse().find((e) => e.type === "run.status")?.seq ?? 0;
  const { run, error, reload } = useRun(id, lastStatus);
  const active = run ? ACTIVE_STATUSES.includes(run.status) : false;
  useInterval(
    () => {
      void reload();
    },
    active ? 3000 : null,
  );

  const sqIndex = useMemo(
    () => Object.fromEntries((run?.plan?.sub_questions ?? []).map((q, i) => [q.id, i + 1])),
    [run?.plan],
  );
  const graph = useMemo(() => (run ? deriveGraph(run, events) : null), [run, events]);
  const counts = useMemo(
    () => ({
      sources: events.filter((e) => e.type === "source.added").length,
      notes: events.filter((e) => e.type === "note.added").length,
    }),
    [events],
  );

  if (error) return <ErrorNote message={error} />;
  if (!run || !graph) return <LoadingBlock />;

  const elapsed = run.active_seconds; // server-side, includes the current job
  const costPct = (Number(run.est_cost_usd) / Number(run.budgets.max_cost_usd)) * 100;
  const cta =
    run.status === "awaiting_plan_approval"
      ? { href: `/runs/${id}/plan`, label: "Review plan" }
      : run.status === "awaiting_report_approval"
        ? { href: `/runs/${id}/report`, label: "Review report" }
        : run.status === "approved"
          ? { href: `/runs/${id}/export`, label: "Export report" }
          : run.status === "partial" || run.status === "rejected"
            ? { href: `/runs/${id}/report`, label: "Open report" }
            : null;

  return (
    <div>
      <div className="mb-space-lg flex flex-wrap items-start justify-between gap-space-lg">
        <div className="min-w-0 max-w-3xl">
          <div className="mb-space-sm flex flex-wrap items-center gap-space-sm">
            <span className="rounded bg-surface-container px-1.5 font-mono text-[11px] text-on-surface-variant">
              RUN {id.slice(0, 8)}
            </span>
            <StatusPill status={run.status} />
            <span
              className={`inline-flex items-center gap-1 text-[11px] ${connected ? "text-emerald-700" : "text-outline"}`}
            >
              <Radio className="h-3 w-3" /> {connected ? "Live" : "Reconnecting…"}
            </span>
          </div>
          <h1 className="font-serif text-headline-lg font-medium">{run.topic}</h1>
          <Kicker className="mt-1">
            {REPORT_TYPE_LABEL[run.report_type]} · {run.depth} depth
          </Kicker>
        </div>
        <div className="flex flex-wrap gap-space-sm">
          {run.trace_url && (
            <Button variant="outline" asChild>
              <a href={run.trace_url} target="_blank" rel="noreferrer">
                Open trace <ExternalLink />
              </a>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href={`/runs/${id}/detail`}>
              <BarChart3 /> Run detail
            </Link>
          </Button>
          {cta && (
            <Button asChild data-testid="run-cta">
              <Link href={cta.href}>
                {cta.label} <ArrowRight />
              </Link>
            </Button>
          )}
        </div>
      </div>

      <StepIndicator active={stepFor(run.status)} className="mb-space-lg" />

      <div className="mb-space-lg grid grid-cols-2 gap-space-sm rounded-xl border border-outline-variant bg-white p-space-md sm:grid-cols-5">
        {[
          ["Active time", formatDuration(elapsed)],
          ["Tokens", formatTokens(run.tokens_in + run.tokens_out)],
          ["Est. cost", formatUsd(run.est_cost_usd, 3)],
          ["Sources", String(Math.max(counts.sources, run.sources))],
          ["Notes", String(Math.max(counts.notes, run.notes))],
        ].map(([k, v]) => (
          <div key={k} className="px-space-sm">
            <p className="text-[11px] text-on-surface-variant">{k}</p>
            <p
              className="font-mono text-data-mono-lg font-semibold"
              data-testid={`stat-${k.toLowerCase().replace(/\W+/g, "-")}`}
            >
              {v}
            </p>
          </div>
        ))}
        <div className="col-span-2 px-space-sm sm:col-span-5">
          <Progress
            value={costPct}
            tone={costPct > 85 ? "danger" : costPct > 60 ? "warning" : "primary"}
            label="Cost budget used"
          />
          <p className="mt-1 text-[11px] text-on-surface-variant">
            {Math.round(costPct)}% of the {formatUsd(run.budgets.max_cost_usd)} cost budget
          </p>
        </div>
      </div>

      {run.status === "partial" && (
        <div className="mb-space-lg">
          <ErrorNote
            message={`This run stopped early (${run.partial_reason}). A partial report was saved.`}
          />
        </div>
      )}
      {run.status === "failed" && run.error && (
        <div className="mb-space-lg">
          <ErrorNote message={`The run failed: ${run.error}`} />
        </div>
      )}

      <div className="grid gap-space-xl lg:grid-cols-[minmax(0,1fr)_420px]">
        <section className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
          <div className="mb-space-md flex items-center justify-between">
            <h2 className="font-semibold">Agent graph</h2>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[10.5px] text-indigo-700">
              Concurrency {run.budgets.research_concurrency}
            </span>
          </div>
          <RunGraph graph={graph} concurrency={run.budgets.research_concurrency} />
        </section>
        <section className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
          <h2 className="mb-space-md font-semibold">Live event stream</h2>
          <EventTimeline events={events} sqIndex={sqIndex} />
        </section>
      </div>
    </div>
  );
}

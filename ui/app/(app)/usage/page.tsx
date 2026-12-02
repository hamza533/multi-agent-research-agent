"use client";

import { useEffect, useState } from "react";

import { ErrorNote, LoadingBlock, PageHeader, StatCard } from "@/components/common";
import { errorMessage, request } from "@/lib/api";
import { formatTokens, formatUsd } from "@/lib/format";

interface UsageSummary {
  days: number;
  runs: number;
  cost_today_usd: string;
  by_agent: { agent: string; calls: number; tokens: number; cost_usd: string }[];
}

export default function UsagePage() {
  const [data, setData] = useState<UsageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    request<UsageSummary>("/usage/summary")
      .then(setData)
      .catch((e) => setError(errorMessage(e)));
  }, []);
  if (error) return <ErrorNote message={error} />;
  if (!data) return <LoadingBlock />;
  const total = data.by_agent.reduce((a, u) => a + Number(u.cost_usd), 0);
  const tokens = data.by_agent.reduce((a, u) => a + u.tokens, 0);
  return (
    <div>
      <PageHeader
        kicker="Cost & telemetry"
        title="Usage, last 30 days"
        description="Estimated at paid-tier prices, so the numbers show what a client deployment would cost. Per-run detail and the Langfuse trace are on each run's detail page."
      />
      <div className="mb-space-xl grid grid-cols-2 gap-space-md lg:grid-cols-4">
        <StatCard label="Runs" value={data.runs} />
        <StatCard
          label="Estimated cost"
          value={formatUsd(total, 3)}
          sub={data.runs ? `${formatUsd(total / data.runs, 3)} per run` : undefined}
        />
        <StatCard label="Tokens" value={formatTokens(tokens)} />
        <StatCard label="Cost today" value={formatUsd(data.cost_today_usd, 3)} />
      </div>
      <div className="overflow-hidden rounded-xl border border-outline-variant bg-white shadow-xs">
        <table className="w-full text-body-sm">
          <thead>
            <tr className="border-b border-outline-variant text-left text-[11px] uppercase tracking-wider text-on-surface-variant">
              <th className="px-space-lg py-2 font-medium">Agent</th>
              <th className="px-space-lg py-2 text-right font-medium">Calls</th>
              <th className="px-space-lg py-2 text-right font-medium">Tokens</th>
              <th className="px-space-lg py-2 text-right font-medium">Cost</th>
            </tr>
          </thead>
          <tbody>
            {data.by_agent.map((u) => (
              <tr key={u.agent} className="border-b border-outline-variant/60 last:border-0">
                <td className="px-space-lg py-2.5 capitalize">{u.agent}</td>
                <td className="px-space-lg py-2.5 text-right font-mono">{u.calls}</td>
                <td className="px-space-lg py-2.5 text-right font-mono">
                  {formatTokens(u.tokens)}
                </td>
                <td className="px-space-lg py-2.5 text-right font-mono">
                  {formatUsd(u.cost_usd, 4)}
                </td>
              </tr>
            ))}
            {data.by_agent.length === 0 && (
              <tr>
                <td colSpan={4} className="px-space-lg py-8 text-center text-on-surface-variant">
                  No usage in the last 30 days.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

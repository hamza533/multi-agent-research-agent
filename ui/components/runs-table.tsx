"use client";

import { ArrowRight, Radio, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { EmptyState, ErrorNote, LoadingBlock, StatusPill } from "@/components/common";
import { errorMessage, runs } from "@/lib/api";
import { formatUsd, REPORT_TYPE_LABEL, relativeTime, runHref } from "@/lib/format";
import { useInterval } from "@/lib/hooks";
import type { RunSummary } from "@/lib/types";

export function RunsTable({
  status,
  emptyTitle,
  emptyText,
}: {
  status?: string;
  emptyTitle: string;
  emptyText: string;
}) {
  const [items, setItems] = useState<RunSummary[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await runs.list({ status, q: q.trim() || undefined, limit: 100 });
      setItems(res.items);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [status, q]);
  useEffect(() => {
    void load();
  }, [load]);
  useInterval(() => void load(), 5000);

  return (
    <div>
      <div className="relative mb-space-md max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter by topic"
          aria-label="Filter runs by topic"
          className="h-9 w-full rounded-lg border border-outline-variant bg-white pl-9 pr-3 text-body-sm outline-none focus:border-indigo-300"
        />
      </div>
      {error && <ErrorNote message={error} />}
      {items === null && !error && <LoadingBlock />}
      {items && items.length === 0 && (
        <EmptyState icon={<Radio />} title={emptyTitle}>
          {emptyText}
        </EmptyState>
      )}
      {items && items.length > 0 && (
        <ul
          className="divide-y divide-outline-variant overflow-hidden rounded-xl border border-outline-variant bg-white shadow-xs"
          data-testid="runs-list"
        >
          {items.map((r) => (
            <li key={r.id}>
              <Link
                href={runHref(r.id, r.status)}
                className="group flex flex-wrap items-center gap-space-md px-space-lg py-space-md hover:bg-surface-container-low"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-[17px] group-hover:text-primary-container">
                    {r.topic}
                  </p>
                  <p className="mt-0.5 text-[12px] text-on-surface-variant">
                    {REPORT_TYPE_LABEL[r.report_type]} · {r.depth} · {r.sources} sources · {r.notes}{" "}
                    notes · {formatUsd(r.est_cost_usd, 3)} · {r.created_by ?? "–"} ·{" "}
                    {relativeTime(r.created_at)}
                  </p>
                </div>
                <StatusPill status={r.status} />
                <ArrowRight className="h-4 w-4 text-outline group-hover:text-primary-container" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

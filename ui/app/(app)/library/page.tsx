"use client";

import { BookOpen, FilePlus2, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { EmptyState, ErrorNote, LoadingBlock, PageHeader, StatCard } from "@/components/common";
import { Button } from "@/components/ui/button";
import { errorMessage, library } from "@/lib/api";
import { formatDate, REPORT_TYPE_LABEL } from "@/lib/format";
import type { LibraryItem, ReportType } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPE_TONE: Record<ReportType, string> = {
  comparison: "bg-indigo-50 text-indigo-700",
  overview: "bg-sky-50 text-sky-700",
  market_scan: "bg-violet-50 text-violet-700",
};

function ReportCard({ item, featured }: { item: LibraryItem; featured?: boolean }) {
  return (
    <Link
      href={`/runs/${item.run_id}/export`}
      className={cn(
        "group flex flex-col rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs transition-colors hover:border-indigo-200",
        featured && "border-t-4 border-t-primary-container",
      )}
      data-testid="library-card"
    >
      <div className="mb-space-sm flex flex-wrap items-center gap-1.5">
        <span
          className={cn(
            "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider",
            TYPE_TONE[item.report_type],
          )}
        >
          {REPORT_TYPE_LABEL[item.report_type]}
        </span>
        {item.support_rate !== null && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            {Math.round(item.support_rate * 100)}% supported
          </span>
        )}
        {item.is_example && (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
            Example
          </span>
        )}
        {item.is_partial && (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
            Partial
          </span>
        )}
        <span className="ml-auto text-[11px] text-outline">{formatDate(item.approved_at)}</span>
      </div>
      <h3
        className={cn(
          "font-serif leading-snug group-hover:text-primary-container",
          featured ? "text-[24px]" : "text-[18px]",
        )}
      >
        {item.title}
      </h3>
      <p className="mt-space-sm line-clamp-2 text-body-sm text-on-surface-variant">{item.topic}</p>
      {item.tags.length > 0 && (
        <div className="mt-space-sm flex flex-wrap gap-1">
          {item.tags.map((tag) => (
            <span
              key={tag}
              className="rounded border border-outline-variant px-1.5 py-0.5 font-mono text-[10.5px] text-on-surface-variant"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
      <div className="mt-auto flex items-center justify-between pt-space-md text-[12px] text-on-surface-variant">
        <span>
          {item.sources} sources · {item.domains} domains
        </span>
        <span>
          {item.approved_by
            ? `Approved by ${item.approved_by}`
            : item.is_partial
              ? "Not reviewed"
              : ""}
        </span>
      </div>
    </Link>
  );
}

export default function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [type, setType] = useState<ReportType | "">("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setItems(null);
    library
      .list({ q: submitted || undefined, report_type: type || undefined })
      .then((r) => setItems(r.items))
      .catch((e) => setError(errorMessage(e)));
  }, [submitted, type]);

  const own = useMemo(() => (items ?? []).filter((i) => !i.is_example), [items]);
  const examples = useMemo(() => (items ?? []).filter((i) => i.is_example), [items]);
  const rates = own.map((i) => i.support_rate).filter((r): r is number => r !== null);
  const mean = rates.length
    ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 1000) / 10
    : null;

  return (
    <div>
      <PageHeader
        kicker="Research library"
        title="Approved reports"
        description="Every report here was fact-checked by the reviewer agent and approved by a person. Search titles, topics and full text."
        actions={
          <Button asChild>
            <Link href="/new">
              <FilePlus2 /> New research
            </Link>
          </Button>
        }
      />
      <div className="mb-space-lg grid grid-cols-2 gap-space-md lg:grid-cols-4">
        <StatCard
          label="Reports"
          value={own.length}
          sub="approved or partial"
          icon={<BookOpen />}
        />
        <StatCard
          label="Mean claim support"
          value={mean === null ? "–" : `${mean}%`}
          sub="share of claims supported"
        />
        <StatCard
          label="Sources cited"
          value={own.reduce((a, i) => a + i.sources, 0)}
          sub="across all reports"
        />
        <StatCard
          label="Examples"
          value={examples.length}
          sub="always available"
          icon={<Sparkles />}
        />
      </div>

      <form
        className="mb-space-lg rounded-xl border border-outline-variant bg-white p-space-md shadow-xs"
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(query.trim());
        }}
      >
        <div className="flex gap-space-sm">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search reports, topics, claims…"
              aria-label="Search reports"
              className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-low pl-9 pr-3 text-body-sm outline-none focus:border-indigo-300"
              data-testid="library-search"
            />
          </div>
          <Button type="submit" variant="outline" className="h-10">
            Search
          </Button>
        </div>
        <div className="mt-space-sm flex flex-wrap gap-1">
          {(["", "comparison", "overview", "market_scan"] as const).map((t) => (
            <button
              key={t || "all"}
              type="button"
              onClick={() => setType(t)}
              className={cn(
                "rounded-md px-2.5 py-1 text-[12px]",
                type === t
                  ? "bg-primary-container font-semibold text-white"
                  : "bg-surface-container-low text-on-surface-variant",
              )}
            >
              {t ? REPORT_TYPE_LABEL[t] : "All"}
            </button>
          ))}
        </div>
      </form>

      {error && <ErrorNote message={error} />}
      {items === null && !error && <LoadingBlock />}
      {items && own.length === 0 && examples.length === 0 && (
        <EmptyState
          icon={<BookOpen />}
          title={submitted ? "No reports match your search" : "No approved reports yet"}
        >
          {submitted
            ? "Try other words or clear the filters."
            : "Reports land here once a reviewer approves them."}
        </EmptyState>
      )}
      {own.length > 0 && (
        <div className="grid gap-space-md md:grid-cols-2 xl:grid-cols-3">
          {own.map((item, i) => (
            <div key={item.report_id} className={cn(i === 0 && !submitted && "md:col-span-2")}>
              <ReportCard item={item} featured={i === 0 && !submitted} />
            </div>
          ))}
        </div>
      )}
      {examples.length > 0 && (
        <section className="mt-space-2xl">
          <h2 className="mb-1 flex items-center gap-2 font-serif text-headline-md">
            <Sparkles className="h-4 w-4 text-amber-600" /> Example reports
          </h2>
          <p className="mb-space-md text-body-sm text-on-surface-variant">
            Pre-generated so the demo always has something to read, even when the free tiers are
            used up.
          </p>
          <div className="grid gap-space-md md:grid-cols-2 xl:grid-cols-3">
            {examples.map((item) => (
              <ReportCard key={item.report_id} item={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

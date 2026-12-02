"use client";

import { ArrowRight, ChevronDown, Gauge, Info, Library, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { ErrorNote, Kicker, PageHeader } from "@/components/common";
import { useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, library, runs, settingsApi } from "@/lib/api";
import { formatDate, REPORT_TYPE_LABEL } from "@/lib/format";
import type { AppSettings, Depth, LibraryItem, ReportType } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEPTHS: {
  id: Depth;
  label: string;
  sq: number;
  sources: number;
  minutes: string;
  blurb: string;
}[] = [
  {
    id: "quick",
    label: "Quick",
    sq: 3,
    sources: 9,
    minutes: "~3 min",
    blurb: "A fast scan with a few strong sources.",
  },
  {
    id: "standard",
    label: "Standard",
    sq: 5,
    sources: 25,
    minutes: "6–8 min",
    blurb: "Balanced depth with full claim checking.",
  },
  {
    id: "deep",
    label: "Deep",
    sq: 6,
    sources: 36,
    minutes: "12–15 min",
    blurb: "Wide sourcing for high-stakes decisions.",
  },
];
const TYPES: { id: ReportType; hint: string }[] = [
  { id: "overview", hint: "What is it, who matters, what's changing" },
  { id: "comparison", hint: "Options side by side, with a recommendation" },
  { id: "market_scan", hint: "Players, segments, trends and sizing" },
];
const RECENCY = [
  { label: "Any time", value: null },
  { label: "Last month", value: 1 },
  { label: "Last 6 months", value: 6 },
  { label: "Last 12 months", value: 12 },
  { label: "Last 2 years", value: 24 },
];

function DomainInput({
  label,
  values,
  onChange,
  tone,
}: {
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
  tone: "allow" | "block";
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim().toLowerCase();
    if (v && !values.includes(v)) onChange([...values, v]);
    setDraft("");
  };
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-outline-variant bg-white p-1.5">
        {values.map((d) => (
          <span
            key={d}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11.5px]",
              tone === "allow"
                ? "bg-indigo-50 text-indigo-800"
                : "bg-rose-50 text-rose-700 line-through",
            )}
          >
            {d}
            <button
              type="button"
              aria-label={`Remove ${d}`}
              onClick={() => onChange(values.filter((x) => x !== d))}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-0.5 text-body-sm outline-none"
          placeholder="example.org"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          aria-label={label}
        />
        <Button type="button" variant="ghost" size="sm" onClick={add}>
          <Plus /> Add
        </Button>
      </div>
    </div>
  );
}

export default function NewResearchPage() {
  const router = useRouter();
  const { can, demoMode } = useSession();
  const [topic, setTopic] = useState("");
  const [focus, setFocus] = useState("");
  const [type, setType] = useState<ReportType>("comparison");
  const [depth, setDepth] = useState<Depth>("standard");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [recency, setRecency] = useState<number | null>(12);
  const [language, setLanguage] = useState("");
  const [allowed, setAllowed] = useState<string[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [recent, setRecent] = useState<LibraryItem[]>([]);

  useEffect(() => {
    settingsApi
      .get()
      .then(setSettings)
      .catch(() => undefined);
    library
      .list()
      .then((r) => setRecent(r.items.slice(0, 4)))
      .catch(() => undefined);
  }, []);

  const profile = DEPTHS.find((d) => d.id === depth)!;
  const estimate = useMemo(() => {
    const cost = depth === "quick" ? 0.08 : depth === "standard" ? 0.2 : 0.35;
    return { ...profile, cost };
  }, [depth, profile]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const run = await runs.create({
        topic: topic.trim(),
        focus: focus.trim(),
        report_type: type,
        depth,
        rules: {
          allowed_domains: allowed,
          blocked_domains: blocked,
          recency_months: recency,
          language: language.trim() || null,
          region: null,
        },
      });
      router.push(`/runs/${run.id}/plan`);
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  }

  const canStart = can("analyst");
  return (
    <form onSubmit={submit}>
      <PageHeader
        kicker="New research · synthesis brief"
        title="Commission an in-depth research brief"
        description="A planner agent turns your topic into sub-questions for you to approve. Researchers then read sources in parallel, a writer drafts from their notes only, and a reviewer checks every claim before you sign off."
      />
      <div className="grid gap-space-xl lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-space-lg">
          <section className="rounded-xl border border-outline-variant bg-white p-space-xl shadow-xs">
            <div className="mb-space-md flex items-center justify-between">
              <Kicker className="text-primary-container">■ Core research objective</Kicker>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                Primary query
              </span>
            </div>
            <Label htmlFor="topic" className="sr-only">
              Topic
            </Label>
            <Textarea
              id="topic"
              aria-label="Research topic"
              required
              minLength={5}
              maxLength={500}
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Open-source vector databases for a mid-size SaaS: comparison for 2026"
              className="resize-none border-indigo-100 bg-indigo-50/40 font-serif text-[20px] leading-snug"
            />
            <p className="mt-space-sm flex items-center gap-1.5 text-body-sm text-on-surface-variant">
              <Info className="h-3.5 w-3.5" /> Be specific: who it&apos;s for, what to compare,
              which constraints matter.
            </p>

            <div className="mt-space-xl space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="focus">Audience and focus</Label>
                <span className="text-[11px] text-outline">Optional</span>
              </div>
              <Input
                id="focus"
                maxLength={500}
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="CTO and platform team; latency, operations effort and licensing matter most"
              />
            </div>

            <fieldset className="mt-space-xl">
              <legend className="mb-1.5 text-body-sm font-medium">Report type</legend>
              <div
                className="grid grid-cols-3 gap-1 rounded-lg bg-surface-container-low p-1"
                role="radiogroup"
              >
                {TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={type === t.id}
                    aria-label={`${REPORT_TYPE_LABEL[t.id]}: ${t.hint}`}
                    title={t.hint}
                    onClick={() => setType(t.id)}
                    className={cn(
                      "rounded-md px-space-md py-2 text-body-sm transition-colors",
                      type === t.id
                        ? "bg-primary-container font-semibold text-white shadow-sm"
                        : "text-on-surface-variant hover:bg-white",
                    )}
                  >
                    {REPORT_TYPE_LABEL[t.id]}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="mt-space-xl">
              <legend className="mb-1.5 text-body-sm font-medium">Depth</legend>
              <div className="grid gap-space-sm sm:grid-cols-3" role="radiogroup">
                {DEPTHS.map((d) => {
                  const disabled = demoMode && d.id === "deep";
                  return (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={depth === d.id}
                      aria-label={`${d.label} depth: about ${d.sources} sources, ${d.minutes}`}
                      disabled={disabled}
                      onClick={() => setDepth(d.id)}
                      className={cn(
                        "rounded-xl border p-space-md text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                        depth === d.id
                          ? "border-primary-container bg-indigo-50/60 ring-1 ring-primary-container"
                          : "border-outline-variant bg-white hover:border-indigo-200",
                      )}
                    >
                      <span className="flex items-center justify-between">
                        <span className="font-semibold">{d.label}</span>
                        <span className="rounded bg-surface-container px-1.5 font-mono text-[10.5px] text-on-surface-variant">
                          {d.minutes}
                        </span>
                      </span>
                      <span className="mt-1 block text-body-sm text-on-surface-variant">
                        ~{d.sources} sources · {d.sq} sub-questions
                      </span>
                      <span className="mt-1 block text-[12px] text-outline">
                        {disabled ? "Not available in the demo" : d.blurb}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </section>

          <section className="rounded-xl border border-outline-variant bg-white shadow-xs">
            <button
              type="button"
              className="flex w-full items-center justify-between px-space-xl py-space-lg"
              onClick={() => setRulesOpen((o) => !o)}
              aria-expanded={rulesOpen}
            >
              <span className="flex items-center gap-space-sm font-semibold">
                Source rules
                <span className="text-body-sm font-normal text-on-surface-variant">
                  {RECENCY.find((r) => r.value === recency)?.label}
                  {allowed.length ? ` · ${allowed.length} allowed` : ""}
                  {blocked.length ? ` · ${blocked.length} blocked` : ""}
                </span>
              </span>
              <ChevronDown
                className={cn("h-4 w-4 transition-transform", rulesOpen && "rotate-180")}
              />
            </button>
            {rulesOpen && (
              <div className="grid gap-space-lg border-t border-outline-variant px-space-xl py-space-lg sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="recency">Recency</Label>
                  <select
                    id="recency"
                    className="h-9 w-full rounded-lg border border-outline-variant bg-white px-2 text-body-sm"
                    value={recency ?? ""}
                    onChange={(e) => setRecency(e.target.value ? Number(e.target.value) : null)}
                  >
                    {RECENCY.map((r) => (
                      <option key={r.label} value={r.value ?? ""}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="language">Language</Label>
                  <Input
                    id="language"
                    placeholder="English"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  />
                </div>
                <DomainInput
                  label="Only these domains"
                  values={allowed}
                  onChange={setAllowed}
                  tone="allow"
                />
                <DomainInput
                  label="Never these domains"
                  values={blocked}
                  onChange={setBlocked}
                  tone="block"
                />
              </div>
            )}
          </section>

          <section className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-space-xl">
            <Kicker className="mb-space-md text-primary-container">Estimate</Kicker>
            <div className="grid grid-cols-2 gap-space-md sm:grid-cols-4">
              {[
                ["Sub-questions", `~${estimate.sq}`],
                ["Sources", `~${estimate.sources}`],
                ["Run time", estimate.minutes],
                ["Est. cost", `$${estimate.cost.toFixed(2)}`],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="rounded-lg border border-indigo-100 bg-white px-space-md py-space-sm"
                >
                  <p className="text-[11px] text-on-surface-variant">{k}</p>
                  <p className="font-mono text-data-mono-lg font-semibold">{v}</p>
                </div>
              ))}
            </div>
            <p className="mt-space-md text-body-sm text-on-surface-variant">
              The planner gives an exact estimate with the plan. Costs use paid-tier prices; the run
              stops with a partial report if it reaches its budget
              {settings ? ` ($${Number(settings.limits.max_run_cost_usd).toFixed(2)})` : ""}.
            </p>
          </section>

          {error && <ErrorNote message={error} />}
          {!canStart && (
            <ErrorNote message="Starting research needs the analyst role. Ask an admin to add it." />
          )}
          <div className="flex items-center gap-space-lg">
            <Button
              type="submit"
              size="lg"
              disabled={submitting || !canStart || topic.trim().length < 5}
              data-testid="create-plan"
            >
              {submitting ? "Creating plan…" : "Create plan"} <ArrowRight />
            </Button>
            <p className="text-body-sm text-on-surface-variant">
              Nothing is searched until you approve the plan.
            </p>
          </div>
        </div>

        <aside className="space-y-space-lg">
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-space-lg">
            <Kicker className="mb-space-sm text-primary-container">Editorial guarantee</Kicker>
            <p className="font-serif text-[17px] italic leading-relaxed text-indigo-950">
              “Every claim cites a note quoted word for word from a source, and a reviewer agent
              checks each one before a person approves the report.”
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant bg-white p-space-lg">
            <p className="mb-space-md flex items-center gap-2 font-semibold">
              <Gauge className="h-4 w-4" /> Limits per run
            </p>
            {settings ? (
              <dl className="space-y-1.5 text-body-sm">
                {[
                  ["Cost budget", `$${Number(settings.limits.max_run_cost_usd).toFixed(2)}`],
                  ["Time budget", `${settings.limits.max_run_minutes} min`],
                  ["Sources", String(settings.limits.max_run_sources)],
                  ["Parallel researchers", String(settings.limits.research_concurrency)],
                  ["Revision loops", String(settings.limits.max_revision_loops)],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between">
                    <dt className="text-on-surface-variant">{k}</dt>
                    <dd className="font-mono">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-body-sm text-on-surface-variant">Loading…</p>
            )}
          </div>
          <div className="rounded-xl border border-outline-variant bg-white p-space-lg">
            <div className="mb-space-md flex items-center justify-between">
              <p className="flex items-center gap-2 font-semibold">
                <Library className="h-4 w-4" /> Recent reports
              </p>
              <Link href="/library" className="text-body-sm text-primary-container hover:underline">
                View all
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">Approved reports appear here.</p>
            ) : (
              <ul className="space-y-space-md">
                {recent.map((r) => (
                  <li key={r.report_id}>
                    <Link href={`/runs/${r.run_id}/export`} className="group block">
                      <p className="font-serif text-[15px] leading-snug group-hover:text-primary-container">
                        {r.title}
                      </p>
                      <p className="mt-0.5 text-[12px] text-on-surface-variant">
                        {r.support_rate !== null && (
                          <span className="font-semibold text-supported">
                            {Math.round(r.support_rate * 100)}% supported
                          </span>
                        )}
                        {" · "}
                        {formatDate(r.approved_at)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </form>
  );
}

"use client";

import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  GripVertical,
  ListTree,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ErrorNote, Kicker, LoadingBlock, StatusPill, StepIndicator } from "@/components/common";
import { useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, runs } from "@/lib/api";
import { formatTokens, formatUsd, REPORT_TYPE_LABEL, runHref } from "@/lib/format";
import { useRun, useRunEvents } from "@/lib/hooks";

interface DraftQuestion {
  key: string;
  question: string;
  intents: string[];
}

let counter = 0;
const key = () => `k${++counter}`;

function IntentChips({ values, onChange }: { values: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (v && values.length < 5) onChange([...values, v]);
    setDraft("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="font-mono text-[10.5px] uppercase tracking-wider text-outline">
        Search intents:
      </span>
      {values.map((v, i) => (
        <span
          key={`${v}-${i}`}
          className="inline-flex items-center gap-1 rounded-md border border-indigo-100 bg-indigo-50 px-2 py-0.5 font-mono text-[11.5px] text-indigo-800"
        >
          {v}
          <button
            type="button"
            aria-label={`Remove “${v}”`}
            onClick={() => onChange(values.filter((_, j) => j !== i))}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {values.length < 5 && (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          placeholder="+ add query"
          aria-label="Add a search query"
          className="min-w-[7rem] bg-transparent px-1 font-mono text-[11.5px] outline-none placeholder:text-outline"
        />
      )}
    </div>
  );
}

export default function PlanReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useSession();
  const { events } = useRunEvents(id);
  // Reload on every plan or status event: "plan.ready" arrives just before the run's status
  // changes to awaiting_plan_approval, so reloading only on the first one could miss it.
  const planEvents = events.filter((e) =>
    ["plan.ready", "checkpoint.waiting", "run.status"].includes(e.type),
  ).length;
  const { run, error, reload } = useRun(id, planEvents);
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [outline, setOutline] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [loadedVersion, setLoadedVersion] = useState<number | null>(null);

  useEffect(() => {
    if (run?.plan && run.plan.version !== loadedVersion) {
      setQuestions(run.plan.sub_questions.map((q) => ({ key: key(), ...q })));
      setOutline(run.plan.outline);
      setLoadedVersion(run.plan.version);
      setDirty(false);
    }
  }, [run, loadedVersion]);

  if (error) return <ErrorNote message={error} />;
  if (!run) return <LoadingBlock />;

  const waiting = run.status === "awaiting_plan_approval";
  if (!run.plan || run.status === "planning") {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <span className="mx-auto mb-4 block h-8 w-8 animate-spin rounded-full border-2 border-primary-container border-t-transparent" />
        <h1 className="font-serif text-headline-lg">The planner is drafting your plan…</h1>
        <p className="mt-2 text-on-surface-variant">
          It breaks “{run.topic}” into sub-questions with search queries and an outline. This
          usually takes under a minute.
        </p>
      </div>
    );
  }

  const edits = () => ({
    sub_questions: questions
      .filter((q) => q.question.trim())
      .map((q) => ({ question: q.question.trim(), intents: q.intents })),
    outline: outline.map((h) => h.trim()).filter(Boolean),
  });
  const update = (fn: () => void) => {
    fn();
    setDirty(true);
  };
  const move = (i: number, by: number) =>
    update(() =>
      setQuestions((qs) => {
        const next = [...qs];
        const [item] = next.splice(i, 1);
        next.splice(i + by, 0, item);
        return next;
      }),
    );

  async function act(kind: "approve" | "cancel" | "save") {
    setBusy(kind);
    try {
      if (kind === "save") {
        await runs.savePlan(id, edits());
        toast.success("Plan saved as a draft.");
        await reload();
      } else if (kind === "cancel") {
        await runs.decidePlan(id, "cancel");
        toast("Run cancelled.");
        router.push("/runs");
      } else {
        await runs.decidePlan(id, "approve", dirty ? edits() : undefined);
        toast.success("Plan approved. Research has started.");
        router.push(`/runs/${id}`);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const est = run.plan.estimate;
  const allowed = can("analyst") && waiting;
  return (
    <div className="pb-24">
      <StepIndicator active={0} className="mb-space-lg" />
      <div className="mb-space-lg flex items-center gap-space-md rounded-xl border border-emerald-200 bg-emerald-50 px-space-lg py-space-md text-body-sm text-emerald-900">
        <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700" />
        <p>
          <span className="font-semibold">Nothing is searched until you approve.</span> No web
          searches or research tokens are spent while this plan waits – it can wait for hours.
        </p>
        <span className="ml-auto hidden rounded border border-emerald-300 px-2 py-0.5 font-mono text-[10.5px] font-semibold sm:inline">
          CHECKPOINT 1 OF 2 · HUMAN
        </span>
      </div>

      <div className="mb-space-xl flex flex-wrap items-start justify-between gap-space-lg">
        <div className="max-w-3xl">
          <Kicker className="mb-space-sm">
            Plan v{run.plan.version} · {REPORT_TYPE_LABEL[run.report_type]} · {run.depth}
          </Kicker>
          <h1 className="font-serif text-headline-xl font-medium">Review the research plan</h1>
          <p className="mt-1 font-serif text-[18px] italic text-on-surface-variant">
            Topic: “{run.topic}”
          </p>
        </div>
        <StatusPill status={run.status} />
      </div>

      {!waiting && (
        <div className="mb-space-lg">
          <ErrorNote message="This plan is no longer waiting for review." />
          <Link
            className="mt-2 inline-block text-body-sm text-primary-container underline"
            href={runHref(id, run.status)}
          >
            Go to the run
          </Link>
        </div>
      )}

      <div className="grid gap-space-xl lg:grid-cols-[minmax(0,1fr)_340px]">
        <section>
          <div className="mb-space-md flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-serif text-headline-md">
              Sub-questions
              <span className="rounded-full bg-indigo-50 px-2 font-sans text-[11px] font-semibold text-indigo-700">
                {questions.length} researchers
              </span>
            </h2>
            <Button
              variant="outline"
              size="sm"
              disabled={!allowed || questions.length >= 8}
              onClick={() =>
                update(() =>
                  setQuestions((qs) => [...qs, { key: key(), question: "", intents: [] }]),
                )
              }
            >
              <Plus /> Add sub-question
            </Button>
          </div>
          <p className="mb-space-md text-body-sm text-on-surface-variant">
            One researcher agent takes each sub-question and runs its search queries. Edit, reorder
            or remove them; changes are saved as a new plan version.
          </p>
          <ol className="space-y-space-md" data-testid="sub-questions">
            {questions.map((q, i) => (
              <li
                key={q.key}
                className="flex gap-space-md rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs"
              >
                <div className="flex flex-col items-center gap-1 pt-1 text-outline">
                  <GripVertical className="h-4 w-4" aria-hidden />
                  <button
                    type="button"
                    aria-label="Move up"
                    disabled={!allowed || i === 0}
                    onClick={() => move(i, -1)}
                    className="disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move down"
                    disabled={!allowed || i === questions.length - 1}
                    onClick={() => move(i, 1)}
                    className="disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="min-w-0 flex-1 space-y-space-sm">
                  <div className="flex items-center gap-space-sm">
                    <span className="rounded bg-surface-container px-1.5 font-mono text-[11px] font-semibold text-on-surface-variant">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <Textarea
                    value={q.question}
                    disabled={!allowed}
                    rows={2}
                    aria-label={`Sub-question ${i + 1}`}
                    onChange={(e) =>
                      update(() =>
                        setQuestions((qs) =>
                          qs.map((x) => (x.key === q.key ? { ...x, question: e.target.value } : x)),
                        ),
                      )
                    }
                    className="resize-none border-transparent px-0 text-[15px] font-semibold shadow-none focus-visible:border-outline-variant focus-visible:px-2"
                  />
                  <IntentChips
                    values={q.intents}
                    onChange={(v) =>
                      update(() =>
                        setQuestions((qs) =>
                          qs.map((x) => (x.key === q.key ? { ...x, intents: v } : x)),
                        ),
                      )
                    }
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete sub-question ${i + 1}`}
                  disabled={!allowed || questions.length <= 1}
                  onClick={() =>
                    update(() => setQuestions((qs) => qs.filter((x) => x.key !== q.key)))
                  }
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ol>
        </section>

        <aside className="space-y-space-lg">
          <div className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
            <p className="mb-space-md flex items-center gap-2 font-semibold">
              <ListTree className="h-4 w-4" /> Proposed outline
            </p>
            <ol className="space-y-2">
              {outline.map((h, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-6 font-mono text-[11px] text-outline">§{i + 1}</span>
                  <Input
                    value={h}
                    disabled={!allowed}
                    aria-label={`Outline heading ${i + 1}`}
                    onChange={(e) =>
                      update(() =>
                        setOutline((o) => o.map((x, j) => (j === i ? e.target.value : x))),
                      )
                    }
                    className="h-8"
                  />
                  <button
                    type="button"
                    aria-label={`Remove heading ${i + 1}`}
                    disabled={!allowed || outline.length <= 1}
                    onClick={() => update(() => setOutline((o) => o.filter((_, j) => j !== i)))}
                    className="text-outline hover:text-on-surface disabled:opacity-30"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ol>
            <Button
              variant="ghost"
              size="sm"
              className="mt-2"
              disabled={!allowed || outline.length >= 12}
              onClick={() => update(() => setOutline((o) => [...o, ""]))}
            >
              <Plus /> Add heading
            </Button>
            <p className="mt-space-sm text-[12px] text-on-surface-variant">
              An executive summary, a “key uncertainties” section and the numbered source list are
              always added.
            </p>
          </div>

          <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-space-lg">
            <Kicker className="mb-space-md text-primary-container">Execution envelope</Kicker>
            <dl className="space-y-1.5 text-body-sm">
              {[
                [
                  "Parallel researchers",
                  `${questions.length} (max ${run.budgets.research_concurrency} at once)`,
                ],
                ["Sources (estimate)", `~${est.sources}`],
                ["LLM calls (estimate)", `~${est.llm_calls}`],
                ["Tokens (estimate)", `~${formatTokens(est.tokens)}`],
                ["Run time", `${est.minutes_low}–${est.minutes_high} min`],
                ["Estimated cost", formatUsd(est.cost_usd)],
                ["Hard cost cap", formatUsd(run.budgets.max_cost_usd)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2">
                  <dt className="text-on-surface-variant">{k}</dt>
                  <dd className="text-right font-mono">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </div>

      {allowed && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-outline-variant bg-white/95 backdrop-blur md:left-60">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-space-sm px-space-2xl py-space-md">
            <Button variant="destructive" onClick={() => act("cancel")} disabled={!!busy}>
              <X /> Cancel run
            </Button>
            <Button variant="outline" onClick={() => act("save")} disabled={!!busy || !dirty}>
              <Save /> Save edits as draft
            </Button>
            <p className="ml-auto hidden text-body-sm text-on-surface-variant sm:block">
              {dirty
                ? "You have unsaved edits; approving saves them."
                : `Plan v${run.plan.version}`}
            </p>
            <Button onClick={() => act("approve")} disabled={!!busy} data-testid="approve-plan">
              {busy === "approve" ? "Starting…" : "Approve plan & start research"} <ArrowRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

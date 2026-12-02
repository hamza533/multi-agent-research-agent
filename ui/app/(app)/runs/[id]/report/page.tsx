"use client";

import {
  Check,
  CheckCircle2,
  FileDown,
  GitCompare,
  MessageSquareWarning,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  EmptyState,
  ErrorNote,
  LoadingBlock,
  StatCard,
  StatusPill,
  StepIndicator,
  stepFor,
} from "@/components/common";
import { ClaimCard, ReportView } from "@/components/report-view";
import { useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, reports, runs } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useRun } from "@/lib/hooks";
import type { Note, Report, ReportVersion, Source, Support } from "@/lib/types";
import { cn } from "@/lib/utils";

type Decision = "approve" | "request_changes" | "reject" | null;
const FILTERS: { id: Support | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "supported", label: "Supported" },
  { id: "partial", label: "Partial" },
  { id: "unsupported", label: "Unsupported" },
];
const TRIGGER: Record<string, string> = {
  initial: "First draft",
  reviewer: "Revised after reviewer",
  human: "Revised after your comment",
  partial: "Partial report",
};

export default function ReportReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useSession();
  const { run, error, reload } = useRun(id);
  const [report, setReport] = useState<Report | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [versions, setVersions] = useState<ReportVersion[]>([]);
  const [version, setVersion] = useState<number | null>(null);
  const [filter, setFilter] = useState<Support | "all">("all");
  const [focused, setFocused] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Decision>(null);
  const [comment, setComment] = useState("");
  const [override, setOverride] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, n, s, v] = await Promise.all([
        reports.get(id, version ?? undefined),
        reports.notes(id),
        reports.sources(id),
        reports.versions(id),
      ]);
      setReport(r);
      setNotes(n);
      setSources(s);
      setVersions(v);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, [id, version]);
  useEffect(() => {
    void load();
  }, [load]);

  const claims = useMemo(
    () => (report?.claims ?? []).filter((c) => filter === "all" || c.support === filter),
    [report, filter],
  );

  if (error) return <ErrorNote message={error} />;
  if (loadError) return <ErrorNote message={loadError} />;
  if (!run || !report) return <LoadingBlock label="Loading the report…" />;

  const review = report.review;
  const latest = versions.at(-1)?.version ?? report.version;
  const isLatest = report.version === latest;
  const waiting = run.status === "awaiting_report_approval" && isLatest;
  const unsupported = report.claims.filter((c) => c.support === "unsupported").length;
  const canDecide = waiting && can("reviewer");

  function focusClaim(claimId: string) {
    setFocused(claimId);
    document
      .getElementById(`claim-${claimId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function decide(action: Exclude<Decision, null>) {
    setBusy(true);
    try {
      await runs.decideReport(id, action, comment, override);
      setDialog(null);
      if (action === "approve") {
        toast.success("Report approved.");
        router.push(`/runs/${id}/export`);
      } else if (action === "request_changes") {
        toast.success("Sent back to the writer with your comment.");
        router.push(`/runs/${id}`);
      } else {
        toast("Report rejected.");
        await reload();
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-24">
      <StepIndicator active={stepFor(run.status)} className="mb-space-lg" />
      <div className="mb-space-lg flex flex-wrap items-start justify-between gap-space-md">
        <div>
          <h1 className="font-serif text-headline-xl font-medium">
            {waiting ? "Checkpoint 2: report verification" : "Report"}
          </h1>
          <p className="mt-1 text-on-surface-variant">{run.topic}</p>
        </div>
        <div className="flex flex-wrap items-center gap-space-sm">
          <StatusPill status={run.status} />
          {(run.status === "approved" || report.is_partial) && (
            <Button variant="outline" asChild>
              <Link href={`/runs/${id}/export`}>
                <FileDown /> Export
              </Link>
            </Button>
          )}
        </div>
      </div>

      {review && (
        <div className="mb-space-lg grid grid-cols-2 gap-space-md lg:grid-cols-4">
          <StatCard
            label="Verified claims"
            value={
              <span>
                {review.supported}
                <span className="text-body-sm text-outline"> / {review.claims}</span>
              </span>
            }
            sub={`${review.partial} partial · ${review.unsupported} unsupported`}
          />
          <StatCard
            label="Sub-question coverage"
            value={`${review.coverage.covered} / ${review.coverage.total}`}
            sub={
              review.coverage.covered === review.coverage.total
                ? "Every sub-question answered"
                : `${review.coverage.total - review.coverage.covered} not covered`
            }
          />
          <StatCard
            label="Source depth"
            value={`${report.sources.length} sources`}
            sub={`${review.distinct_domains} distinct domains (target ${review.min_domains})`}
          />
          <StatCard
            label="Reviewer loop"
            value={`${review.loop} / ${review.max_loops}`}
            sub={TRIGGER[report.trigger] ?? report.trigger}
          />
        </div>
      )}

      {!isLatest && (
        <div className="mb-space-md rounded-lg border border-indigo-200 bg-indigo-50 px-space-md py-space-sm text-body-sm">
          You are looking at version {report.version}.{" "}
          <button
            className="font-semibold text-primary-container underline"
            onClick={() => setVersion(null)}
          >
            Back to the latest (v{latest})
          </button>
        </div>
      )}
      {report.human_comment && (
        <div className="mb-space-md rounded-lg border border-outline-variant bg-white px-space-md py-space-sm text-body-sm">
          <span className="font-semibold">Comment on this version:</span> {report.human_comment}
        </div>
      )}

      <div className="grid gap-space-xl lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="rounded-xl border border-outline-variant bg-white px-space-2xl py-space-xl shadow-xs">
          <ReportView
            report={report}
            notes={notes}
            focusedClaim={focused}
            onFocusClaim={focusClaim}
          />
        </section>

        <aside className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <Tabs
            defaultValue="review"
            className="rounded-xl border border-outline-variant bg-white p-space-md shadow-xs"
          >
            <TabsList className="mb-space-md">
              <TabsTrigger value="review">Review & claims</TabsTrigger>
              <TabsTrigger value="sources">Sources ({sources.length})</TabsTrigger>
              <TabsTrigger value="versions">Versions (v{latest})</TabsTrigger>
            </TabsList>
            <TabsContent value="review" className="space-y-space-md">
              {review ? (
                <div
                  className="rounded-lg bg-surface-container-low p-space-md text-body-sm"
                  data-testid="review-summary"
                >
                  <p className="font-semibold">Reviewer summary</p>
                  <p className="mt-1 text-on-surface-variant">{review.summary}</p>
                </div>
              ) : (
                <p className="text-body-sm text-on-surface-variant">
                  This version was not reviewed.
                </p>
              )}
              <div className="flex flex-wrap gap-1">
                {FILTERS.map((f) => {
                  const n =
                    f.id === "all"
                      ? report.claims.length
                      : report.claims.filter((c) => c.support === f.id).length;
                  return (
                    <button
                      key={f.id}
                      onClick={() => setFilter(f.id)}
                      className={cn(
                        "rounded-md px-2 py-1 text-[12px]",
                        filter === f.id
                          ? "bg-primary-container font-semibold text-white"
                          : "bg-surface-container-low text-on-surface-variant",
                      )}
                    >
                      {f.label} ({n})
                    </button>
                  );
                })}
              </div>
              <div className="space-y-space-sm">
                {claims.map((c) => (
                  <ClaimCard
                    key={c.id}
                    claim={c}
                    active={focused === c.id}
                    onClick={() => focusClaim(c.id)}
                  />
                ))}
                {claims.length === 0 && (
                  <p className="py-4 text-center text-body-sm text-on-surface-variant">
                    No claims in this group.
                  </p>
                )}
              </div>
            </TabsContent>
            <TabsContent value="sources">
              <ul className="divide-y divide-outline-variant">
                {sources.map((s) => (
                  <li key={s.id} className="py-space-sm">
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-body-sm font-medium hover:text-primary-container"
                    >
                      {s.title}
                    </a>
                    <p className="mt-0.5 flex flex-wrap gap-x-2 font-mono text-[11px] text-on-surface-variant">
                      <span>{s.domain}</span>
                      <span>{formatDate(s.published_at)}</span>
                      <span>quality {s.quality_score.toFixed(2)}</span>
                      <span>{s.notes} notes</span>
                    </p>
                  </li>
                ))}
              </ul>
            </TabsContent>
            <TabsContent value="versions">
              <ol className="space-y-space-sm">
                {[...versions].reverse().map((v) => (
                  <li key={v.version}>
                    <button
                      onClick={() => setVersion(v.version === latest ? null : v.version)}
                      className={cn(
                        "w-full rounded-lg border p-space-md text-left hover:border-indigo-200",
                        v.version === report.version
                          ? "border-indigo-300 bg-indigo-50/50"
                          : "border-outline-variant",
                      )}
                      data-testid="version-item"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">v{v.version}</span>
                        <span className="text-[11px] text-on-surface-variant">
                          {formatDateTime(v.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[12px] text-on-surface-variant">
                        {TRIGGER[v.trigger] ?? v.trigger} · {v.status}
                      </p>
                      <p className="mt-1 font-mono text-[11px]">
                        <span className="text-supported">{v.supported}✓</span>{" "}
                        <span className="text-partial">{v.partial}~</span>{" "}
                        <span className="text-unsupported">{v.unsupported}✗</span>
                      </p>
                    </button>
                  </li>
                ))}
              </ol>
              <p className="mt-space-md flex items-center gap-1 text-[12px] text-on-surface-variant">
                <GitCompare className="h-3.5 w-3.5" /> Every version is kept; select one to read it.
              </p>
            </TabsContent>
          </Tabs>
        </aside>
      </div>

      {waiting && !can("reviewer") && (
        <div className="mt-space-lg">
          <EmptyState icon={<ShieldAlert />} title="Waiting for a reviewer">
            Only people with the reviewer role can approve or reject a report.
          </EmptyState>
        </div>
      )}

      {canDecide && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-outline-variant bg-white/95 backdrop-blur md:left-60">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-space-sm px-space-2xl py-space-md">
            <Button variant="destructive" onClick={() => setDialog("reject")}>
              <XCircle /> Reject
            </Button>
            <Button
              variant="outline"
              onClick={() => setDialog("request_changes")}
              data-testid="request-changes"
            >
              <MessageSquareWarning /> Request changes
            </Button>
            <p className="ml-auto hidden text-body-sm text-on-surface-variant sm:block">
              {unsupported
                ? `${unsupported} unsupported claim(s): approving needs an override reason.`
                : "Approved reports can be exported and emailed."}
            </p>
            <Button
              onClick={() => (unsupported ? setDialog("approve") : void decide("approve"))}
              disabled={busy}
              data-testid="approve-report"
            >
              <Check /> Approve report
            </Button>
          </div>
        </div>
      )}

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog === "approve"
                ? "Approve with unsupported claims?"
                : dialog === "request_changes"
                  ? "Request changes"
                  : "Reject this report?"}
            </DialogTitle>
            <DialogDescription>
              {dialog === "approve"
                ? `${unsupported} claim(s) are not supported by their sources. Approving anyway is logged with your reason.`
                : dialog === "request_changes"
                  ? "The writer revises the report using your comment; the reviewer checks it again and it comes back here. All versions are kept."
                  : "The run ends and the report is not exported. You can add a reason."}
            </DialogDescription>
          </DialogHeader>
          {dialog === "approve" ? (
            <Textarea
              value={override}
              onChange={(e) => setOverride(e.target.value)}
              placeholder="Why these claims are acceptable (e.g. verified with the vendor by phone)"
              aria-label="Override reason"
              rows={3}
            />
          ) : (
            <Textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={
                dialog === "request_changes" ? "What should change?" : "Reason (optional)"
              }
              aria-label="Comment"
              rows={4}
              data-testid="decision-comment"
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant={dialog === "reject" ? "destructive-solid" : "default"}
              disabled={
                busy ||
                (dialog === "approve" && !override.trim()) ||
                (dialog === "request_changes" && !comment.trim())
              }
              onClick={() => dialog && void decide(dialog)}
              data-testid="confirm-decision"
            >
              {dialog === "approve" ? (
                <>
                  <CheckCircle2 /> Approve with override
                </>
              ) : dialog === "request_changes" ? (
                "Send to writer"
              ) : (
                "Reject report"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

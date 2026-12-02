"use client";

import { CheckCircle2, Download, FileText, Mail, Plus, RefreshCw, Send, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ErrorNote, Kicker, LoadingBlock } from "@/components/common";
import { useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { errorMessage, reports, settingsApi } from "@/lib/api";
import { formatDate, formatDateTime, REPORT_TYPE_LABEL } from "@/lib/format";
import { useRun } from "@/lib/hooks";
import type { AppSettings, Delivery, Report } from "@/lib/types";
import { cn } from "@/lib/utils";

const EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;

export default function ExportPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useSession();
  const { run, error } = useRun(id);
  const [report, setReport] = useState<Report | null>(null);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [attach, setAttach] = useState(true);
  const [sending, setSending] = useState(false);

  const loadDeliveries = useCallback(() => {
    reports
      .deliveries(id)
      .then(setDeliveries)
      .catch(() => undefined);
  }, [id]);
  useEffect(() => {
    reports
      .get(id)
      .then(setReport)
      .catch(() => undefined);
    settingsApi
      .get()
      .then(setSettings)
      .catch(() => undefined);
    loadDeliveries();
  }, [id, loadDeliveries]);
  useEffect(() => {
    if (!deliveries.some((d) => d.status === "queued")) return;
    const t = setTimeout(loadDeliveries, 2500);
    return () => clearTimeout(t);
  }, [deliveries, loadDeliveries]);

  if (error) return <ErrorNote message={error} />;
  if (!run || !report) return <LoadingBlock />;
  const exportable = report.status === "approved" || report.is_partial;
  if (!exportable) {
    return (
      <div className="space-y-space-md">
        <ErrorNote message="This report hasn't been approved yet, so it can't be exported." />
        <Link href={`/runs/${id}/report`} className="text-body-sm text-primary-container underline">
          Go to report review
        </Link>
      </div>
    );
  }

  const addRecipient = () => {
    const v = draft.trim().toLowerCase();
    if (!v) return;
    if (!EMAIL.test(v)) {
      toast.error(`“${v}” is not an email address.`);
      return;
    }
    if (!recipients.includes(v)) setRecipients([...recipients, v]);
    setDraft("");
  };

  async function send() {
    setSending(true);
    try {
      await reports.email(id, recipients, attach);
      toast.success("Email queued. It will be sent once, even if you click again.");
      loadDeliveries();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  const review = report.review;
  const domains = new Set(report.sources.map((s) => s.domain)).size;
  return (
    <div>
      <div
        className={cn(
          "mb-space-xl flex flex-wrap items-center gap-space-md rounded-xl border px-space-lg py-space-md",
          report.is_partial ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50",
        )}
        data-testid="approved-banner"
      >
        <CheckCircle2
          className={cn("h-6 w-6", report.is_partial ? "text-amber-600" : "text-emerald-600")}
        />
        <div>
          <p className="font-semibold">
            {report.is_partial
              ? "Partial report saved"
              : `Report approved${report.approved_by_name ? ` by ${report.approved_by_name}` : ""}`}
          </p>
          <p className="text-body-sm text-on-surface-variant">
            {report.is_partial
              ? `The run stopped early (${report.partial_reason}); the export is labelled as partial.`
              : `${formatDateTime(report.approved_at)} · version ${report.version}${review ? ` · ${review.supported}/${review.claims} claims supported` : ""}${report.override_reason ? " · approved with a logged override" : ""}`}
          </p>
        </div>
        <Button variant="outline" size="sm" className="ml-auto" asChild>
          <Link href={`/runs/${id}/report`}>Open report</Link>
        </Button>
      </div>

      <div className="grid gap-space-xl lg:grid-cols-[minmax(0,1fr)_400px]">
        <section>
          <Kicker className="mb-space-md">PDF preview · first page</Kicker>
          <div className="mx-auto aspect-[1/1.414] max-w-[560px] rounded-lg border border-outline-variant bg-white px-12 pt-24 shadow-lg">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-container">
              {REPORT_TYPE_LABEL[run.report_type]} report
            </p>
            <h2 className="mt-4 font-serif text-[30px] leading-tight text-slate-900">
              {report.title}
            </h2>
            <p className="mt-6 text-[13px] leading-7 text-slate-600">
              Topic: {run.topic}
              <br />
              {run.options.focus && (
                <>
                  Audience: {run.options.focus}
                  <br />
                </>
              )}
              {report.approved_at && <>Approved {formatDate(report.approved_at)}</>}
            </p>
            <div className="mt-10 flex flex-wrap gap-2 text-[12px]">
              {[
                `${report.sources.length} sources`,
                `${domains} domains`,
                review ? `${review.supported}/${review.claims} claims supported` : null,
              ]
                .filter(Boolean)
                .map((t) => (
                  <span
                    key={t}
                    className="rounded border border-indigo-200 px-2 py-1 text-indigo-800"
                  >
                    {t}
                  </span>
                ))}
            </div>
          </div>
        </section>

        <aside className="space-y-space-lg">
          <div className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
            <p className="mb-space-md font-semibold">Export</p>
            <div className="space-y-space-sm">
              <a
                href={reports.pdfUrl(id)}
                className="flex items-center gap-space-md rounded-lg border border-outline-variant p-space-md hover:border-indigo-200 hover:bg-indigo-50/40"
                data-testid="download-pdf"
                download
              >
                <FileText className="h-5 w-5 text-rose-600" />
                <span className="flex-1">
                  <span className="block font-semibold">Download PDF</span>
                  <span className="text-[12px] text-on-surface-variant">
                    Cover page, linked citations, numbered sources
                  </span>
                </span>
                <Download className="h-4 w-4 text-on-surface-variant" />
              </a>
              <a
                href={reports.markdownUrl(id)}
                className="flex items-center gap-space-md rounded-lg border border-outline-variant p-space-md hover:border-indigo-200 hover:bg-indigo-50/40"
                data-testid="download-md"
                download
              >
                <FileText className="h-5 w-5 text-slate-600" />
                <span className="flex-1">
                  <span className="block font-semibold">Download Markdown</span>
                  <span className="text-[12px] text-on-surface-variant">
                    Citation links to each source URL
                  </span>
                </span>
                <Download className="h-4 w-4 text-on-surface-variant" />
              </a>
            </div>
          </div>

          <div className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
            <p className="mb-space-md flex items-center gap-2 font-semibold">
              <Mail className="h-4 w-4" /> Email the report
            </p>
            {!can("reviewer") ? (
              <p className="text-body-sm text-on-surface-variant">
                Emailing reports needs the reviewer role.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-outline-variant p-1.5">
                  {recipients.map((r) => (
                    <span
                      key={r}
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[12px] text-indigo-800"
                    >
                      {r}
                      <button
                        aria-label={`Remove ${r}`}
                        onClick={() => setRecipients(recipients.filter((x) => x !== r))}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <input
                    className="min-w-[10rem] flex-1 bg-transparent px-1 py-0.5 text-body-sm outline-none"
                    placeholder="name@company.com"
                    value={draft}
                    aria-label="Recipient email"
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        addRecipient();
                      }
                    }}
                    onBlur={addRecipient}
                  />
                  <Button variant="ghost" size="sm" onClick={addRecipient}>
                    <Plus /> Add
                  </Button>
                </div>
                {settings?.demo_mode && (
                  <p className="mt-1.5 text-[12px] text-amber-800">
                    Demo mode: only{" "}
                    {settings.demo.email_allowlist.join(", ") || "the allow-listed address"} can
                    receive reports.
                  </p>
                )}
                {settings && !settings.integrations.email && (
                  <p className="mt-1.5 text-[12px] text-on-surface-variant">
                    Email isn’t set up on this server (SMTP_HOST), so sending will fail.
                  </p>
                )}
                <label className="mt-space-md flex items-center justify-between text-body-sm">
                  Attach the PDF
                  <Switch checked={attach} onCheckedChange={setAttach} />
                </label>
                <Button
                  className="mt-space-md w-full"
                  disabled={!recipients.length || sending}
                  onClick={send}
                >
                  <Send /> {sending ? "Queuing…" : "Send report"}
                </Button>
              </>
            )}
            {deliveries.length > 0 && (
              <div className="mt-space-lg border-t border-outline-variant pt-space-md">
                <div className="mb-space-sm flex items-center justify-between">
                  <Kicker>Deliveries</Kicker>
                  <button
                    onClick={loadDeliveries}
                    aria-label="Refresh deliveries"
                    className="text-outline hover:text-on-surface"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ul className="space-y-space-sm text-body-sm">
                  {deliveries.map((d) => (
                    <li key={d.id} className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate">{d.recipients.join(", ")}</span>
                        <span className="text-[11px] text-on-surface-variant">
                          {formatDateTime(d.created_at)}
                        </span>
                        {d.error && (
                          <span className="block text-[11px] text-rose-700">{d.error}</span>
                        )}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          d.status === "sent" && "bg-emerald-50 text-emerald-700",
                          d.status === "queued" && "bg-indigo-50 text-indigo-700",
                          d.status === "failed" && "bg-rose-50 text-rose-700",
                        )}
                      >
                        {d.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

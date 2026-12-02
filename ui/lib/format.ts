import type { ReportType, RunStatus } from "./types";

export function formatDate(value: string | null | undefined): string {
  if (!value) return "–";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "–";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTime(value: string): string {
  const d = new Date(value);
  return d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function relativeTime(value: string | null | undefined, now = Date.now()): string {
  if (!value) return "–";
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return "–";
  const s = Math.round((now - t) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} d ago`;
  return formatDate(value);
}

export function formatUsd(value: string | number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || value === "") return "–";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  return `$${n.toFixed(digits)}`;
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return m ? `${m}m ${String(rest).padStart(2, "0")}s` : `${rest}s`;
}

export function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

export const REPORT_TYPE_LABEL: Record<ReportType, string> = {
  overview: "Overview",
  comparison: "Comparison",
  market_scan: "Market scan",
};

export const STATUS_LABEL: Record<RunStatus, string> = {
  planning: "Planning",
  awaiting_plan_approval: "Plan ready for review",
  researching: "Researching",
  writing: "Writing",
  reviewing: "Reviewing",
  awaiting_report_approval: "Report ready for review",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
  failed: "Failed",
  partial: "Partial",
};

export const ACTIVE_STATUSES: RunStatus[] = ["planning", "researching", "writing", "reviewing"];
export const WAITING_STATUSES: RunStatus[] = ["awaiting_plan_approval", "awaiting_report_approval"];

/** Where a run's main page is, given its status. */
export function runHref(id: string, status: RunStatus): string {
  if (status === "awaiting_plan_approval") return `/runs/${id}/plan`;
  if (status === "awaiting_report_approval") return `/runs/${id}/report`;
  if (status === "approved") return `/runs/${id}/export`;
  if (status === "partial" || status === "rejected") return `/runs/${id}/report`;
  return `/runs/${id}`;
}

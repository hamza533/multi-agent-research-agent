import { Check, CircleDot } from "lucide-react";

import { STATUS_LABEL } from "@/lib/format";
import type { RunStatus, Support } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Kicker({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "font-mono text-label-caps font-semibold uppercase text-on-surface-variant",
        className,
      )}
    >
      {children}
    </p>
  );
}

export function PageHeader({
  kicker,
  title,
  description,
  actions,
}: {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-space-xl flex flex-wrap items-end justify-between gap-space-lg">
      <div className="min-w-0 max-w-3xl">
        {kicker && <Kicker className="mb-space-sm">{kicker}</Kicker>}
        <h1 className="font-serif text-headline-xl font-medium text-on-surface">{title}</h1>
        {description && (
          <p className="mt-space-sm text-body-lg text-on-surface-variant">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-space-sm">{actions}</div>}
    </div>
  );
}

const STATUS_TONE: Record<RunStatus, string> = {
  planning: "bg-indigo-50 text-indigo-700 border-indigo-200",
  awaiting_plan_approval: "bg-amber-50 text-amber-800 border-amber-200",
  researching: "bg-indigo-50 text-indigo-700 border-indigo-200",
  writing: "bg-indigo-50 text-indigo-700 border-indigo-200",
  reviewing: "bg-indigo-50 text-indigo-700 border-indigo-200",
  awaiting_report_approval: "bg-amber-50 text-amber-800 border-amber-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
  cancelled: "bg-slate-100 text-slate-600 border-slate-200",
  failed: "bg-rose-50 text-rose-700 border-rose-200",
  partial: "bg-amber-50 text-amber-800 border-amber-200",
};

export function StatusPill({ status, className }: { status: RunStatus; className?: string }) {
  const live = ["planning", "researching", "writing", "reviewing"].includes(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-semibold",
        STATUS_TONE[status],
        className,
      )}
      data-testid="run-status"
      data-status={status}
    >
      {live && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

const SUPPORT_STYLE: Record<Support, string> = {
  supported: "bg-supported-soft text-supported border-emerald-200",
  partial: "bg-partial-soft text-partial border-amber-200",
  unsupported: "bg-unsupported-soft text-unsupported border-rose-200",
};

export const SUPPORT_LABEL: Record<Support, string> = {
  supported: "Supported",
  partial: "Partially supported",
  unsupported: "Unsupported",
};

export function SupportBadge({ support }: { support: Support | null }) {
  if (!support) {
    return (
      <span className="rounded-full border border-outline-variant px-2 py-0.5 text-[11px] text-on-surface-variant">
        Not reviewed
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        SUPPORT_STYLE[support],
      )}
    >
      {SUPPORT_LABEL[support]}
    </span>
  );
}

export const STEPS = ["Plan", "Research", "Write", "Review", "Approve"] as const;

export function stepFor(status: RunStatus): number {
  switch (status) {
    case "planning":
    case "awaiting_plan_approval":
      return 0;
    case "researching":
      return 1;
    case "writing":
      return 2;
    case "reviewing":
      return 3;
    case "awaiting_report_approval":
      return 4;
    default:
      return 5;
  }
}

export function StepIndicator({ active, className }: { active: number; className?: string }) {
  return (
    <ol
      className={cn(
        "flex flex-wrap items-center gap-x-space-lg gap-y-space-sm rounded-xl border border-outline-variant bg-white px-space-lg py-space-md",
        className,
      )}
      aria-label="Progress"
    >
      {STEPS.map((label, i) => {
        const done = i < active;
        const current = i === active;
        return (
          <li key={label} className="flex items-center gap-space-sm">
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-semibold",
                done && "border-primary-container bg-primary-container text-white",
                current && "border-primary-container bg-primary-fixed text-primary-container",
                !done && !current && "border-outline-variant text-outline",
              )}
            >
              {done ? (
                <Check className="h-3.5 w-3.5" />
              ) : current ? (
                <CircleDot className="h-3.5 w-3.5" />
              ) : (
                i + 1
              )}
            </span>
            <span
              className={cn(
                "text-body-sm",
                current ? "font-semibold text-on-surface" : "text-on-surface-variant",
              )}
              aria-current={current ? "step" : undefined}
            >
              {label}
            </span>
            {i < STEPS.length - 1 && (
              <span className="hidden h-px w-8 bg-outline-variant sm:block" aria-hidden />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  children,
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-outline-variant bg-white p-space-lg", className)}>
      <div className="flex items-start justify-between gap-space-sm">
        <Kicker>{label}</Kicker>
        {icon && <span className="text-on-surface-variant [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      </div>
      <div className="mt-space-sm font-mono text-data-mono-lg font-semibold text-on-surface">
        {value}
      </div>
      {sub && <p className="mt-0.5 text-body-sm text-on-surface-variant">{sub}</p>}
      {children}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-outline-variant bg-white px-space-xl py-12 text-center">
      {icon && <div className="mb-space-md text-outline [&_svg]:h-8 [&_svg]:w-8">{icon}</div>}
      <p className="font-medium text-on-surface">{title}</p>
      {children && (
        <div className="mt-space-xs max-w-md text-body-sm text-on-surface-variant">{children}</div>
      )}
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-200 bg-rose-50 px-space-lg py-space-md text-body-sm text-rose-800"
    >
      {message}
    </div>
  );
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-space-sm py-10 text-body-sm text-on-surface-variant">
      <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary-container border-t-transparent" />
      {label}
    </div>
  );
}

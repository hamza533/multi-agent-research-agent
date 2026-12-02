"use client";

import {
  BarChart3,
  ClipboardCheck,
  FilePlus2,
  Library,
  LogOut,
  Radio,
  Settings,
  Telescope,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { useSession } from "@/components/session";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { runs, settingsApi } from "@/lib/api";
import { useInterval } from "@/lib/hooks";
import type { AppSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROLE_LABEL = { admin: "Admin", analyst: "Analyst", reviewer: "Reviewer" } as const;

function NavLink({
  href,
  icon,
  label,
  active,
  badge,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
  badge?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-space-sm rounded-lg px-space-md py-2 text-body-sm transition-colors [&_svg]:h-4 [&_svg]:w-4",
        active
          ? "bg-primary-container font-semibold text-white shadow-sm"
          : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface",
      )}
      aria-current={active ? "page" : undefined}
    >
      {icon}
      <span className="flex-1">{label}</span>
      {badge}
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, demoMode, logout, isAdmin } = useSession();
  const [active, setActive] = useState(0);
  const [pending, setPending] = useState(0);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [a, p] = await Promise.all([
        runs.list({ status: "active", limit: 1 }),
        runs.list({ status: "awaiting_report_approval", limit: 1 }),
      ]);
      setActive(a.total);
      setPending(p.total);
    } catch {
      /* the badge is decoration; ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
    settingsApi
      .get()
      .then(setSettings)
      .catch(() => undefined);
  }, [refresh, pathname]);
  useInterval(refresh, 10_000);

  const is = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  const role = user.roles.includes("admin")
    ? "Admin"
    : user.roles.map((r) => ROLE_LABEL[r]).join(" & ");

  return (
    <div className="flex min-h-screen bg-surface">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-outline-variant bg-white px-space-md py-space-lg md:flex">
        <Link href="/new" className="mb-space-xl flex items-center gap-space-sm px-space-sm">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-container text-white">
            <Telescope className="h-4 w-4" />
          </span>
          <span className="font-semibold text-on-surface">Scout Research</span>
          <span className="ml-auto rounded border border-outline-variant px-1.5 font-mono text-[10px] text-on-surface-variant">
            v0.1
          </span>
        </Link>
        <nav className="flex flex-col gap-1" aria-label="Main">
          <NavLink href="/new" icon={<FilePlus2 />} label="New research" active={is("/new")} />
          <NavLink
            href="/runs"
            icon={<Radio />}
            label="Live runs"
            active={pathname === "/runs" || (is("/runs") && !pathname.endsWith("/report"))}
            badge={
              active > 0 ? (
                <span
                  className="h-2 w-2 rounded-full bg-emerald-500"
                  aria-label={`${active} running`}
                />
              ) : undefined
            }
          />
          <NavLink
            href="/review"
            icon={<ClipboardCheck />}
            label="Report review"
            active={is("/review") || pathname.endsWith("/report")}
            badge={
              pending > 0 ? (
                <span className="rounded-full bg-amber-100 px-1.5 text-[10.5px] font-semibold text-amber-800">
                  {pending} pending
                </span>
              ) : undefined
            }
          />
          <NavLink
            href="/library"
            icon={<Library />}
            label="Research library"
            active={is("/library")}
          />
          <NavLink
            href="/usage"
            icon={<BarChart3 />}
            label="Cost & telemetry"
            active={is("/usage")}
          />
        </nav>
        <div className="mt-auto flex flex-col gap-1">
          <NavLink href="/settings" icon={<Settings />} label="Settings" active={is("/settings")} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="mt-space-sm flex items-center gap-space-sm rounded-lg border border-outline-variant px-space-sm py-space-sm text-left hover:bg-surface-container-low"
                data-testid="user-menu"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-fixed font-semibold text-primary-container">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-body-sm font-semibold text-on-surface">
                    {user.name}
                  </span>
                  <span className="block truncate text-[11px] text-on-surface-variant">{role}</span>
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {isAdmin && (
                <DropdownMenuItem asChild>
                  <Link href="/settings">Users & settings</Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => void logout()}>
                <LogOut className="mr-2 h-4 w-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-space-md border-b border-outline-variant bg-white/90 px-space-xl backdrop-blur">
          <Link href="/new" className="flex items-center gap-2 font-semibold md:hidden">
            <Telescope className="h-4 w-4 text-primary-container" /> Scout
          </Link>
          <p className="hidden text-body-sm text-on-surface-variant md:block">
            Workspace <span className="mx-1 text-outline">/</span>
            <span className="text-on-surface">Research</span>
          </p>
          <div className="ml-auto flex items-center gap-space-sm">
            {settings?.integrations.tracing && (
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Trace connected
              </span>
            )}
            {demoMode && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold tracking-wider text-amber-800">
                DEMO MODE
              </span>
            )}
            <nav className="flex gap-1 md:hidden" aria-label="Mobile">
              <Link href="/runs" className="rounded px-2 py-1 text-body-sm">
                Runs
              </Link>
              <Link href="/library" className="rounded px-2 py-1 text-body-sm">
                Library
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-space-lg py-space-xl sm:px-space-2xl">
          {children}
        </main>
      </div>
    </div>
  );
}

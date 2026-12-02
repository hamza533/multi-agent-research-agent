"use client";

import { CheckCircle2, CircleSlash, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ErrorNote, Kicker, LoadingBlock, PageHeader } from "@/components/common";
import { useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage, settingsApi, usersApi } from "@/lib/api";
import type { AppSettings, Role, User } from "@/lib/types";

const LIMIT_LABEL: Record<string, string> = {
  research_concurrency: "Parallel researchers",
  max_sources_per_question: "Sources per sub-question",
  max_revision_loops: "Revision loops",
  min_distinct_domains: "Minimum distinct domains",
  max_run_cost_usd: "Cost budget per run (USD)",
  max_run_minutes: "Time budget per run (min)",
  max_run_sources: "Sources per run",
  max_run_llm_calls: "LLM calls per run",
  max_run_tokens: "Tokens per run",
};

function Integration({ label, on, detail }: { label: string; on: boolean; detail: string }) {
  return (
    <li className="flex items-center gap-space-md py-2">
      {on ? (
        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
      ) : (
        <CircleSlash className="h-4 w-4 text-outline" />
      )}
      <span className="flex-1 font-medium">{label}</span>
      <span className="text-body-sm text-on-surface-variant">{detail}</span>
    </li>
  );
}

export default function SettingsPage() {
  const { isAdmin, demoMode } = useSession();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    email: "",
    name: "",
    password: "",
    roles: ["analyst"] as Role[],
  });

  const loadUsers = useCallback(() => {
    if (isAdmin)
      usersApi
        .list()
        .then(setUsers)
        .catch(() => undefined);
  }, [isAdmin]);
  useEffect(() => {
    settingsApi
      .get()
      .then(setSettings)
      .catch((e) => setError(errorMessage(e)));
    loadUsers();
  }, [loadUsers]);

  async function addUser(e: React.FormEvent) {
    e.preventDefault();
    try {
      await usersApi.create(form.email, form.name, form.password, form.roles);
      toast.success(`Added ${form.email}.`);
      setForm({ email: "", name: "", password: "", roles: ["analyst"] });
      loadUsers();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  if (error) return <ErrorNote message={error} />;
  if (!settings) return <LoadingBlock />;
  const i = settings.integrations;
  return (
    <div>
      <PageHeader
        kicker="Settings"
        title="Workspace settings"
        description="Limits and integrations come from the server's environment (.env); they are shown here read-only."
      />
      <div className="grid gap-space-xl lg:grid-cols-2">
        <section className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
          <Kicker className="mb-space-sm">Integrations</Kicker>
          <ul className="divide-y divide-outline-variant">
            <Integration
              label="LLM"
              on={i.llm}
              detail={
                i.llm_provider === "mock"
                  ? "Mock (offline)"
                  : `${settings.llm_model} · ${settings.llm_max_rpm} req/min`
              }
            />
            <Integration
              label="Web research"
              on={i.search}
              detail={i.search_provider === "mock" ? "Mock (offline)" : "Tavily"}
            />
            <Integration
              label="Tracing"
              on={i.tracing}
              detail={i.tracing ? "Langfuse" : "Off (no keys)"}
            />
            <Integration
              label="Email delivery"
              on={i.email}
              detail={i.email ? "SMTP" : "Off (no SMTP_HOST)"}
            />
          </ul>
          <p className="mt-space-md text-body-sm text-on-surface-variant">
            Worker mode: <span className="font-mono">{settings.worker_mode}</span> · Runs are kept
            for {settings.retention_days} days.
          </p>
        </section>
        <section className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs">
          <Kicker className="mb-space-sm">Limits per run</Kicker>
          <dl className="divide-y divide-outline-variant text-body-sm">
            {Object.entries(settings.limits).map(([k, v]) => (
              <div key={k} className="flex justify-between py-2">
                <dt className="text-on-surface-variant">{LIMIT_LABEL[k] ?? k}</dt>
                <dd className="font-mono">{String(v)}</dd>
              </div>
            ))}
          </dl>
          {settings.demo_mode && (
            <p className="mt-space-md rounded-lg bg-amber-50 p-space-md text-body-sm text-amber-900">
              Demo mode: {settings.demo.daily_runs} new runs a day, ${settings.demo.daily_cost_usd}{" "}
              daily cost cap, quick and standard depth only, email only to the allow-list.
            </p>
          )}
        </section>

        {isAdmin && (
          <section className="rounded-xl border border-outline-variant bg-white p-space-lg shadow-xs lg:col-span-2">
            <Kicker className="mb-space-md">Users and roles</Kicker>
            <ul className="mb-space-lg divide-y divide-outline-variant text-body-sm">
              {users.map((u) => (
                <li key={u.id} className="flex items-center justify-between py-2">
                  <span>
                    <span className="font-medium">{u.name}</span>{" "}
                    <span className="text-on-surface-variant">{u.email}</span>
                  </span>
                  <span className="font-mono text-[12px]">{u.roles.join(", ")}</span>
                </li>
              ))}
            </ul>
            {demoMode ? (
              <p className="text-body-sm text-on-surface-variant">
                Adding users is off in the demo.
              </p>
            ) : (
              <form onSubmit={addUser} className="grid gap-space-md sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="u-email">Email</Label>
                  <Input
                    id="u-email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="u-name">Name</Label>
                  <Input
                    id="u-name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="u-pass">Password (12+ characters)</Label>
                  <Input
                    id="u-pass"
                    type="password"
                    minLength={12}
                    required
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                </div>
                <fieldset className="space-y-1">
                  <legend className="text-body-sm font-medium">Roles</legend>
                  <div className="flex gap-space-md pt-1.5 text-body-sm">
                    {(["analyst", "reviewer", "admin"] as Role[]).map((r) => (
                      <label key={r} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={form.roles.includes(r)}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              roles: e.target.checked
                                ? [...form.roles, r]
                                : form.roles.filter((x) => x !== r),
                            })
                          }
                        />
                        {r}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Button
                  type="submit"
                  className="sm:col-span-4 sm:w-fit"
                  disabled={!form.roles.length}
                >
                  <UserPlus /> Add user
                </Button>
              </form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

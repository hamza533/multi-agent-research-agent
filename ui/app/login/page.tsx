"use client";

import { Telescope } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { ErrorNote } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, auth, errorMessage, setCsrfToken } from "@/lib/api";
import type { AuthConfig } from "@/lib/types";

/** Only allow same-origin relative paths as the post-login destination. */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/login")) {
    return "/new";
  }
  return value;
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    auth
      .config()
      .then(setConfig)
      .catch(() => setConfig({ demo_mode: false, demo_credentials: null }));
    auth
      .me()
      .then(() => router.replace(next))
      .catch(() => undefined);
  }, [router, next]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await auth.login(email.trim(), password);
      setCsrfToken(res.csrf_token);
      router.replace(next);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Incorrect email or password."
          : errorMessage(err),
      );
      setSubmitting(false);
    }
  }

  const demo = config?.demo_credentials ?? null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface p-space-lg">
      <section className="w-full max-w-md rounded-2xl border border-outline-variant bg-white p-8 shadow-sm">
        <div className="mb-7 text-center">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-container text-white">
            <Telescope className="h-6 w-6" />
          </span>
          <h1 className="font-serif text-headline-lg font-medium">Scout Research</h1>
          <p className="mx-auto mt-1 max-w-xs text-body-sm text-on-surface-variant">
            Cited, fact-checked research reports. Sign in to start a run or review one.
          </p>
          {config?.demo_mode && (
            <span className="mt-3 inline-block rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold tracking-wider text-amber-800">
              DEMO MODE
            </span>
          )}
        </div>
        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && <ErrorNote message={error} />}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        {demo && (
          <div className="mt-6 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-body-sm">
            <p className="font-semibold text-on-surface">Demo account</p>
            <p className="mt-1 text-on-surface-variant">
              One user with the analyst and reviewer roles; the two approval steps stay separate.
            </p>
            <p className="mt-2 font-mono text-[12px]">
              {demo.email} · {demo.password}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => {
                setEmail(demo.email);
                setPassword(demo.password);
              }}
            >
              Use demo account
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

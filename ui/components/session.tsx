"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { ApiError, auth, setCsrfToken } from "@/lib/api";
import type { AuthConfig, User } from "@/lib/types";

interface SessionValue {
  user: User;
  isAdmin: boolean;
  /** Admins hold every role. */
  can: (role: "analyst" | "reviewer" | "admin") => boolean;
  demoMode: boolean;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

/** Loads the signed-in user (GET /auth/me). Redirects to /login when there is no session. */
export function SessionProvider({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [me, cfg] = await Promise.all([
          auth.me(),
          auth.config().catch(() => ({ demo_mode: false, demo_credentials: null })),
        ]);
        if (cancelled) return;
        setCsrfToken(me.csrf_token);
        setUser(me.user);
        setConfig(cfg);
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) {
          const next =
            typeof window !== "undefined"
              ? window.location.pathname + window.location.search
              : pathname;
          router.replace(`/login?next=${encodeURIComponent(next)}`);
        } else {
          setError(
            e instanceof Error ? e.message : "We couldn’t sign you in. Please refresh the page.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Only on mount: the session does not change while navigating.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = useCallback(async () => {
    try {
      await auth.logout();
    } catch {
      /* the cookie may already be gone */
    }
    setCsrfToken(null);
    router.replace("/login");
  }, [router]);

  const value = useMemo<SessionValue | null>(
    () =>
      user
        ? {
            user,
            isAdmin: user.roles.includes("admin"),
            can: (role) => user.roles.includes("admin") || user.roles.includes(role),
            demoMode: config?.demo_mode ?? false,
            logout,
          }
        : null,
    [user, config, logout],
  );

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-space-lg text-center">
        <div>
          <p className="text-headline-md">Could not load your session</p>
          <p className="mt-space-xs text-body-sm text-on-surface-variant">{error}</p>
        </div>
      </div>
    );
  }
  if (!value) return <>{fallback}</>;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

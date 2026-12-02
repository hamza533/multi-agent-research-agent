"use client";

import { AppShell } from "@/components/app-shell";
import { SessionProvider } from "@/components/session";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider fallback={<div className="min-h-screen bg-surface" aria-busy="true" />}>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}

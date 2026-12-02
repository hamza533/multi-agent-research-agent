"use client";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WakeUpGate } from "@/components/wake-up-gate";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={200}>
      <WakeUpGate>{children}</WakeUpGate>
      <Toaster />
    </TooltipProvider>
  );
}

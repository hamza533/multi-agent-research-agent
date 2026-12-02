"use client";

import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn("relative flex items-center gap-space-sm overflow-x-auto pb-space-xs", className)}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "group inline-flex items-center gap-space-xs whitespace-nowrap rounded-lg px-space-md py-space-sm text-body-sm text-on-surface-variant transition-colors hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-container disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-primary-container data-[state=active]:font-semibold data-[state=active]:text-on-secondary-container data-[state=active]:shadow-sm",
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn("focus-visible:outline-none", className)}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

/** Count chip used inside a TabsTrigger (inverts on the active tab). */
function TabCount({ value }: { value: number | undefined }) {
  return (
    <span className="rounded bg-surface-container px-1.5 py-0.5 font-mono text-data-mono-sm text-on-surface-variant group-data-[state=active]:bg-on-secondary-container/20 group-data-[state=active]:text-on-secondary-container">
      {value ?? 0}
    </span>
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, TabCount };

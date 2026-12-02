import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-lg bg-surface-container-lowest px-space-md text-body-base text-on-surface shadow-xs outline-none transition-all placeholder:text-on-surface-variant/70 focus-visible:ring-2 focus-visible:ring-primary-container disabled:cursor-not-allowed disabled:bg-surface-container-low disabled:opacity-70 file:border-0 file:bg-transparent file:text-body-sm file:font-medium",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };

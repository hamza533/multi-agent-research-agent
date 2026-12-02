"use client";

import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      // Top right, below the 64px header: at the bottom, toasts covered the review footer's
      // Approve button right after "Changes saved".
      position="top-right"
      offset={{ top: 76, right: 24 }}
      mobileOffset={{ top: 72 }}
      closeButton
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-surface-container-lowest group-[.toaster]:text-on-surface group-[.toaster]:border-outline-variant group-[.toaster]:shadow-lg group-[.toaster]:rounded-xl",
          description: "group-[.toast]:text-on-surface-variant",
          actionButton: "group-[.toast]:bg-primary-container group-[.toast]:text-white",
          cancelButton: "group-[.toast]:bg-surface-container-low group-[.toast]:text-on-surface",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

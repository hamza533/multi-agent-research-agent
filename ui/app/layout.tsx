import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Scout Research", template: "%s · Scout Research" },
  description:
    "Research reports in minutes, not days: every claim cited, fact-checked by a reviewer agent, and approved by a human.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

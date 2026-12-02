import type { NextConfig } from "next";

// The API origin the /api/* rewrite points at. Rewrites are resolved when `next build` runs and
// baked into the standalone output, so API_URL (or NEXT_PUBLIC_API_URL) must be set at build time
// (the Dockerfile exposes it as a build arg).
const apiUrl = (
  process.env.API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:8000"
).replace(/\/+$/, "");

const isDev = process.env.NODE_ENV !== "production";

// Next.js App Router injects inline bootstrap scripts, so script-src needs 'unsafe-inline' unless a
// per-request nonce is used (which would force dynamic rendering on every page).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // No upgrade-insecure-requests: it would break the production build served over plain
  // http://localhost in docker compose. HTTPS is enforced by the host (Vercel) plus HSTS below.
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  // Gzip would buffer Server-Sent Events proxied through the /api rewrite; the host compresses.
  compress: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }];
  },
  async headers() {
    // Every UI route. Proxied /api/* responses keep the API's own headers (e.g. so the original PDF
    // still opens in the browser's viewer).
    return [{ source: "/((?!api/).*)", headers: securityHeaders }];
  },
};

export default nextConfig;

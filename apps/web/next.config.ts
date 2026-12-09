import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Content policy in report-only mode first: it is made exact from the reports
 * before it starts refusing anything (pattern from the agora project).
 * `script-src` needs 'unsafe-inline' because Next bootstraps hydration inline.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

/**
 * Every page carries these. `Strict-Transport-Security` is deliberately absent:
 * Vercel serves it, and setting it here would also pin localhost to HTTPS.
 */
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy-Report-Only", value: CONTENT_SECURITY_POLICY },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
];

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript sources.
  transpilePackages: ["@helpino/content-schema", "@helpino/rules-engine", "@helpino/ui"],
  devIndicators: false,
  // Unknown URLs outside a locale (`/foo/bar/baz/qux`) get a page of their own:
  // the root layout sits under `[locale]`, so there is no layout to compose one from.
  experimental: { globalNotFound: true },
  poweredByHeader: false,
  env: {
    // The service worker's version (components/service-worker.tsx): each build
    // gets its own, so a deploy installs the worker anew and refreshes its offline pages.
    // A deploy from the CLI, not from git, has the variable set but empty: `||`, not `??`.
    NEXT_PUBLIC_BUILD_ID: process.env["VERCEL_GIT_COMMIT_SHA"] || String(Date.now()),
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // The service worker is checked for updates on every visit, never served stale.
      // `source` matches the path alone, so it also covers `/sw.js?v=…&locales=…`.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default createNextIntlPlugin("./i18n/request.ts")(nextConfig);

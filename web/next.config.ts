import type { NextConfig } from "next";

/**
 * cacheComponents is deliberately OFF: every page is per-user (session cookie) and uses a
 * per-request CSP nonce, so everything renders dynamically. See docs/CONTRACT.md.
 */
/**
 * OLR pattern (branch imac/olr-test only): this Vercel build serves the client-rendered UI itself — only the
 * *.olr.tsx / *.olr.ts files are routes (and no proxy.ts / instrumentation.ts) — and rewrites every /api/* call to
 * the iMac test server, instead of redirecting everything to the iMac. Off everywhere else (main, the iMac builds),
 * so their config is unchanged. See src/lib/olr/README.md.
 */
const OLR_TEST = !!process.env.VERCEL && (process.env.BAKOM_OLR_TEST === "1" || process.env.VERCEL_GIT_COMMIT_REF === "imac/olr-test");
const OLR_API = "https://imac-social-media.tailb14351.ts.net:10000/olrtest/api/:path*";

const nextConfig: NextConfig = {
  // Inlined into every bundle (proxy.ts reads it) only on the test build.
  ...(OLR_TEST ? { env: { BAKOM_OLR_TEST: "1" }, pageExtensions: ["olr.tsx", "olr.ts"] } : {}),
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2"],
  // appInfo() reads ../.git, so the tracer copied the whole repo history (~200 MB) into every admin function;
  // on Vercel that pushed the bundles past the size cap and split them beyond the Hobby 12-function limit.
  // Vercel only: elsewhere (iMac, Docker) Turbopack rejects a glob that leaves the project root.
  ...(process.env.VERCEL ? { outputFileTracingExcludes: { "*": ["../.git/**"] } } : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Kept from the time Vercel proxied to the iMac; harmless.
  experimental: { serverActions: { allowedOrigins: ["bakom-comint.vercel.app"] } },
  // K/L Watch moved from /tokoh (revamp, Oct 2026); old links and bookmarks keep working (308).
  async redirects() {
    return [
      // Server and database live on the iMac (Oct 2026). On Vercel this app only sends the browser there, through the
      // iMac's Tailscale Funnel. A redirect, not a rewrite: proxying every request through Vercel made pages hang.
      ...(process.env.VERCEL && !OLR_TEST
        ? [{ source: "/:path*", destination: "https://imac-social-media.tailb14351.ts.net:10000/:path*", permanent: false }]
        : []),
      { source: "/tokoh", destination: "/kl", permanent: true },
      { source: "/tokoh/:path*", destination: "/kl/:path*", permanent: true },
    ];
  },
  ...(OLR_TEST ? { rewrites: async () => ({ beforeFiles: [{ source: "/api/:path*", destination: OLR_API }], afterFiles: [], fallback: [] }) } : {}),
  async headers() {
    return [
      // Only the Generate laporan preview may be framed, and only by our own pages (src/proxy.ts PREVIEW_PATH).
      { source: "/:path((?!api/laporan/generate/html$).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
      { source: "/api/laporan/generate/html", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;

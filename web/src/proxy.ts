import { NextResponse, type NextRequest } from "next/server";
import { PRINT_TOKEN_HEADER, readPrintToken } from "@/lib/reports/tokens";

/**
 * Runs before every page/API request:
 *  1. Per-request CSP nonce (Next applies it to its own scripts automatically).
 *  2. Optimistic auth gate: no session cookie -> /login (pages) or 401 (API).
 *     Real validation happens in requireUser()/requireCapability()/getApiUser() — never rely on this alone.
 *     Exception: the PDF renderer loads /laporan/<id>/print with a valid print token header instead of a
 *     cookie (it talks plain http, where the __Host- cookie is never sent). The page verifies it again.
 */
const PUBLIC_PATHS = [
  "/login",
  "/setup-mfa",
  "/api/health",
  "/api/olr/login",
  // /olr-test and /api/olr/* skip this proxy entirely (matcher below): the OLR speed-test Vercel build crashed in it
  // (500 MIDDLEWARE_INVOCATION_FAILED), and the iMac checks the session on /api/olr/* itself.
  ...(process.env.BAKOM_OLR_TEST === "1" ? ["/olr-test", "/api/olr"] : []),
];
// Same rule as lib/auth/session.ts: only the name for the current cookie mode counts.
const SESSION_COOKIE =
  (process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : process.env.NODE_ENV === "production")
    ? "__Host-bakom_session"
    : "bakom_session";

const PRINT_PATH = /^\/laporan\/([0-9a-fA-F-]{36})\/print$/;

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function hasPrintToken(request: NextRequest): boolean {
  const id = PRINT_PATH.exec(request.nextUrl.pathname)?.[1];
  const secret = process.env.SESSION_SECRET;
  return !!id && !!secret && readPrintToken(secret, request.headers.get(PRINT_TOKEN_HEADER), id) !== null;
}

function buildCsp(nonce: string): string {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (React style props, Recharts) need 'unsafe-inline' for styles only.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/**
 * The "Generate laporan" preview (lib/reports/generate-route.ts) is a stored, self-contained report page shown in a
 * sandboxed iframe on /laporan: no scripts at all, its own inline styles, fonts and images as data: URIs, and only our
 * own pages may frame it. Every other response keeps buildCsp() and frame-ancestors 'none'.
 */
export const PREVIEW_PATH = "/api/laporan/generate/html";
const PREVIEW_CSP = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  "sandbox",
].join("; ");

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = request.cookies.has(SESSION_COOKIE);

  if (!hasSession && !isPublic(pathname) && !hasPrintToken(request)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = pathname === PREVIEW_PATH ? PREVIEW_CSP : buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // Lets (app)/layout 404 non-admins on /admin/* before streaming starts (set here, so never client-controlled).
  requestHeaders.set("x-pathname", pathname);
  // Lets the shell render the status/ticker of the date in the URL on a full load (layouts get no searchParams).
  requestHeaders.set("x-search", request.nextUrl.search);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|olr-test|api/olr|favicon.ico|robots.txt|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};

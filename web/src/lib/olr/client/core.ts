/**
 * OLR client plumbing shared by useOlr, olrPost and the timing badge: the error type, the login redirect target and
 * the "last call" timing store (speed test). Browser-only; no server imports.
 */

export class OlrHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** /login?next=<current path + query> (what the production proxy does for a missing session). */
export function loginHref(): string {
  const { pathname, search } = window.location;
  return pathname === "/" && !search ? "/login" : `/login?next=${encodeURIComponent(pathname + search)}`;
}

export interface OlrTiming {
  method: "GET" | "POST";
  path: string;
  status: number;
  /** Round trip in ms (request start → body parsed). */
  ms: number;
  /** Compressed bytes on the wire when the browser exposes them (Resource Timing), else null. */
  bytes: number | null;
}

let last: OlrTiming | null = null;
const listeners = new Set<() => void>();

export function recordTiming(t: OlrTiming): void {
  last = t;
  for (const l of listeners) l();
}
export const subscribeTiming = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const lastTiming = () => last;

/** Transfer size of the newest resource entry for `url` (0 when cross-origin without TAO; we are same-origin). */
export function transferBytes(url: string): number | null {
  const abs = new URL(url, window.location.href).href;
  const e = performance.getEntriesByName(abs, "resource").at(-1) as PerformanceResourceTiming | undefined;
  return e?.encodedBodySize || null;
}

/** fetch() against the same origin (Vercel rewrites /api/* to the iMac): JSON in/out, timed. */
export async function olrFetch<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: T | null; error: string | null }> {
  const t0 = performance.now();
  const r = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: { accept: "application/json", ...(method === "POST" ? { "content-type": "application/json" } : {}) },
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
  });
  const json = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  recordTiming({ method, path, status: r.status, ms: Math.round(performance.now() - t0), bytes: transferBytes(path) });
  if (r.ok) return { status: r.status, data: json, error: null };
  return { status: r.status, data: null, error: json?.error ?? `Gagal memuat data (HTTP ${r.status}).` };
}

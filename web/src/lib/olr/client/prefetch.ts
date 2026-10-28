import { rangeQuery } from "@/lib/range";
import { cacheGeneration, prefetchOlr, saveData, seedOlr } from "./cache";
import { olrFetch } from "./core";

/** A page's GET URL for its URL search params: the exact string the page passes to useOlr (else the cache misses). */
export type OlrApiFor = (search: URLSearchParams) => string | null;

/**
 * Page pathname → its data URL, used by the shell to prefetch on hover/focus/idle and for neighbouring dates.
 * Page agents: add ONE line for your page (keep it the same expression as in your page.olr.tsx).
 */
const ROUTES: Record<string, OlrApiFor> = {
  "/": (sp) => `/api/olr/overview${sp.get("d") ? `?d=${encodeURIComponent(sp.get("d")!)}` : ""}`,
  "/presiden": (sp) => `/api/olr/presiden${rangeQuery(sp)}`,
};

/** The data URL of an in-app href ("/presiden?d=2026-10-27"), or null when the page has no registered loader. */
export function olrPrefetchFor(href: string): string | null {
  const u = new URL(href, "http://olr.local");
  if (u.origin !== "http://olr.local") return null;
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
  return Object.hasOwn(ROUTES, path) ? ROUTES[path](u.searchParams) : null;
}

/** prefetchOlr(olrPrefetchFor(href)). */
export function prefetchHref(href: string, opts?: { priority?: boolean }): void {
  prefetchOlr(olrPrefetchFor(href), opts);
}

/** The sidebar modules warmed in one /api/olr/bundle call (the iMac skips keys that have no builder yet). */
export const BUNDLE_KEYS = ["overview", "presiden", "isu", "program", "kl", "media", "org", "laporan"];

const warming = new Set<string>();

/**
 * Warm every module's payload for edition `d` (null = latest) with ONE request, split into the per-URL cache entries
 * useOlr reads (and persisted with them). One call per date at a time; failures are ignored (pages load on their own).
 */
export async function warmOlrBundle(d: string | null): Promise<void> {
  const key = d ?? "";
  if (saveData() || warming.has(key)) return;
  warming.add(key);
  const gen = cacheGeneration();
  try {
    const r = await olrFetch<Record<string, { url: string; etag: string; data: unknown }>>(
      "GET",
      `/api/olr/bundle?keys=${BUNDLE_KEYS.join(",")}${d ? `&d=${encodeURIComponent(d)}` : ""}`,
    );
    for (const it of Object.values(r.data ?? {})) if (it && typeof it.url === "string") seedOlr(it.url, it.data, it.etag, gen);
  } catch {
    /* offline: pages fetch their own payload */
  } finally {
    warming.delete(key);
  }
}

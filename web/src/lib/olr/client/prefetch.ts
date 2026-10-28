import { olrApi } from "@/lib/olr/paths";
import { cacheGeneration, prefetchOlr, saveData, seedOlr } from "./cache";
import { olrFetch } from "./core";

/** A page's GET URL for its URL search params: the exact string the page passes to useOlr (else the cache misses). */
export type OlrApiFor = (search: URLSearchParams, segment: string) => string | null;

/**
 * Page pathname → its data URL (lib/olr/paths.ts, the same expression the page uses), for the shell's prefetch on
 * hover/focus/click and for neighbouring dates. `*` matches one dynamic segment (passed as `segment`).
 * Page agents: add ONE line for your page.
 */
const ROUTES: Record<string, OlrApiFor> = {
  "/": (sp) => olrApi.overview(sp),
  "/presiden": (sp) => olrApi.presiden(sp),
  "/isu": (sp) => olrApi.isu(sp),
  "/isu/*": (sp, key) => olrApi.isuKey(key, sp),
  "/program": (sp) => olrApi.program(sp),
  "/program/*": (sp, key) => olrApi.programKey(key, sp),
  "/kl": (sp) => olrApi.kl(sp),
  "/kl/*": (sp, slug) => olrApi.klProfile(slug, sp),
  "/media": (sp) => olrApi.media(sp),
  "/org": (sp) => olrApi.org(sp),
  "/laporan": (sp) => olrApi.laporan(sp),
  "/profil": () => olrApi.profil(),
  "/panduan": () => olrApi.panduan(),
};

/** Sistem pages: prefetched only for admins (setOlrPrefetchAdmin), so other users never cache a 404. */
const ADMIN_ROUTES: Record<string, OlrApiFor> = {
  "/admin/log": (sp) => olrApi.adminLog(sp),
  "/admin/pengguna": (sp) => olrApi.adminPengguna(sp),
  "/admin/pengaturan": () => olrApi.adminPengaturan(),
  "/admin/kesehatan": () => olrApi.adminKesehatan(),
};

let admin = false;
/** The shell tells the registry whether the signed-in user may open /admin/* (OlrShell.me.isAdmin). */
export function setOlrPrefetchAdmin(isAdmin: boolean): void {
  admin = isAdmin;
}

/** The data URL of an in-app href ("/presiden?d=2026-10-27"), or null when the page has no registered loader. */
export function olrPrefetchFor(href: string): string | null {
  const u = new URL(href, "http://olr.local");
  if (u.origin !== "http://olr.local") return null;
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
  if (Object.hasOwn(ROUTES, path)) return ROUTES[path](u.searchParams, "");
  if (admin && Object.hasOwn(ADMIN_ROUTES, path)) return ADMIN_ROUTES[path](u.searchParams, "");
  const m = /^(\/[^/]+)\/([^/]+)$/.exec(path);
  const dyn = m && `${m[1]}/*`;
  return dyn && Object.hasOwn(ROUTES, dyn) ? ROUTES[dyn](u.searchParams, m[2]) : null;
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

"use client";

import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { notFound, usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertStrip } from "@/components/shell/AlertStrip";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { EditionNavContext } from "@/components/shell/EditionPicker";
import { ShellActionsContext, type ShellActions } from "@/components/shell/ShellActions";
import { ShellDataProvider } from "@/components/shell/ShellData";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { pageTitle } from "@/lib/nav";
import { busyState, clearOlrCache, fetchOlr, peek, prefetchOlr, subscribe } from "@/lib/olr/client/cache";
import { loginHref } from "@/lib/olr/client/core";
import { olrPost } from "@/lib/olr/client/olrPost";
import { olrPrefetchFor, prefetchHref, setOlrPrefetchAdmin, warmOlrBundle } from "@/lib/olr/client/prefetch";
import type { OlrShell } from "@/lib/olr/types";
import type { ShellSnapshot } from "@/lib/queries/shell";
import { hrefWith, rangeLabel, rangeQuery, resolveRange, selectedEdition, type RangeState } from "@/lib/range";
import type { Running } from "@/lib/running";
import { parseTheme } from "@/lib/theme";
import { TimingBadge } from "./TimingBadge";

const ShellCtx = createContext<OlrShell | null>(null);

/** The shell payload (user + capabilities, editions, running edition, unread) once loaded; null before. */
export const useOlrShell = () => useContext(ShellCtx);

const ACTIONS: ShellActions = {
  logout: async () => {
    await olrPost("/api/olr/logout").catch(() => null);
    clearOlrCache();
    // A full load on purpose: drops every cached payload and shell state of the signed-out user.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  },
  markRead: (id) => olrPost<{ result: boolean }>("/api/olr/actions/notifications", { id }).then((r) => r.result),
  markAllRead: (type) => olrPost<{ result: number }>("/api/olr/actions/notifications", { all: true, type }).then((r) => r.result),
};


const shellKey = (query: string) => `/api/olr/shell${query}`;
/** Short label of a selection for the loading pill: "27 Okt" for a day, the range label otherwise. */
const shortLabel = (s: RangeState) => (s.mode === "day" ? fmtDate(s.date, "d MMM") : rangeLabel(s));

interface PendingNav {
  search: URLSearchParams;
  label: string;
}

/**
 * Client twin of components/shell/AppShell for the OLR build: the same Sidebar, TopBar (edition picker with ?d=/?r=,
 * search, status, bell, theme, account menu), AlertStrip and CommandPalette, fed by GET /api/olr/shell (cached like
 * page payloads; again per selected date). The page renders in parallel and fetches its own payload.
 * Feels instant: links prefetch their page's payload on hover/focus/idle, neighbouring dates prefetch once a page
 * has loaded, and a date change shows at once (picker label, progress bar, dimmed page + "Memuat …" pill).
 */
export function OlrAppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [shell, setShell] = useState<OlrShell | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingNav | null>(null);
  const seeded = useRef(new Map<string, ShellSnapshot>());
  const busy = useSyncExternalStore(subscribe, busyState, () => 0);
  const clearPending = useCallback(() => setPending(null), []);

  const take = useCallback((s: OlrShell) => {
    const snap = s.snapshot as ShellSnapshot | null;
    if (snap) seeded.current.set(snap.status.date, snap);
    setShell(s);
  }, []);

  useEffect(() => {
    const key = shellKey(rangeQuery(new URLSearchParams(window.location.search)));
    const hit = peek(key)?.data as OlrShell | undefined;
    if (hit) void Promise.resolve(hit).then(take); // the tab's cached shell paints at once; fetchOlr refetches it when stale
    fetchOlr(key)
      .then((e) => (e.status === 401 ? router.replace(loginHref()) : e.data ? take(e.data as OlrShell) : setError(e.error ?? null)))
      .catch(() => setError("Server data tidak terjangkau."));
  }, [router, take]);

  // ShellDataProvider asks for each selected date once; the first comes from the initial shell call.
  const fetcher = useCallback(
    async (date: string) => {
      const hit = seeded.current.get(date);
      if (hit) return hit;
      const e = await fetchOlr(shellKey(`?d=${date}`));
      const s = e.data as OlrShell | undefined;
      if (!s?.snapshot) throw new Error(e.error ?? "no snapshot");
      take(s);
      return s.snapshot as ShellSnapshot;
    },
    [take],
  );

  useEffect(() => {
    document.title = `${pageTitle(pathname)} · Bakom COMINT`;
  }, [pathname]);

  const editions = useMemo(() => shell?.editions ?? [], [shell]);
  const dates = useMemo(() => editions.map((e) => e.date), [editions]);

  // Date picker (arrows, calendar, keyboard): show the new selection now, start its data calls, then navigate.
  const nav = useMemo(
    () => ({
      pending: pending?.search ?? null,
      navigate: (href: string, next: RangeState) => {
        const search = new URLSearchParams(href.split("?")[1] ?? "");
        setPending({ search, label: shortLabel(next) });
        prefetchHref(href, { priority: true });
        const date = selectedEdition(search, dates);
        if (date) prefetchOlr(shellKey(`?d=${date}`), { priority: true });
        router.push(href);
      },
    }),
    [pending, dates, router],
  );

  const me = shell?.me;
  useEffect(() => setOlrPrefetchAdmin(!!me?.isAdmin), [me]);
  if (me && !me.isAdmin && (pathname === "/admin" || pathname.startsWith("/admin/"))) notFound();
  const dim = pending !== null || busy === 2;

  return (
    <ShellCtx value={shell}>
      <ShellActionsContext value={ACTIONS}>
        <ShellDataProvider initial={null} dates={dates} fetcher={fetcher}>
          <EditionNavContext value={nav}>
            <div className="min-h-dvh md:pl-[var(--rail-w)] xl:pl-[var(--sidebar-w)]">
              {(dim || busy > 0) && <ProgressBar />}
              <a
                href="#main"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-md)] focus:bg-brand focus:px-3 focus:py-2 focus:font-semibold focus:text-on-brand"
              >
                Lewati ke konten
              </a>
              <Sidebar isAdmin={!!me?.isAdmin} />
              {me ? (
                <Suspense>
                  <TopBar
                    user={{ name: me.name, email: me.email, role: me.role, isAdmin: me.isAdmin }}
                    editions={editions}
                    running={shell.running as Running | null}
                    theme={parseTheme(document.documentElement.dataset.theme)}
                    unread={shell.unread}
                  />
                  <AlertStrip />
                </Suspense>
              ) : (
                <div aria-hidden className="sticky top-0 z-20 h-[var(--topbar-h)] border-b border-line bg-bg/85" />
              )}
              <main id="main" aria-busy={dim || undefined} className="relative mx-auto w-full max-w-[var(--content-max)] px-4 pt-5 pb-16 md:px-6 md:pt-6">
                {error && (
                  <p role="alert" className="mb-4 rounded-[var(--radius-sm)] bg-negative-soft px-3 py-2.5 text-sm font-semibold text-negative-fg">
                    Gagal memuat data shell: {error}
                  </p>
                )}
                <Suspense>
                  <NavAssist dates={dates} pending={pending} clearPending={clearPending} dim={dim} pendingLabel={pending?.label} />
                </Suspense>
                <div className={cn("transition-opacity duration-[var(--dur-fast)]", dim && "pointer-events-none opacity-50")}>
                  <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
                </div>
              </main>
              {me && (
                <Suspense>
                  <CommandPalette isAdmin={me.isAdmin} canProfile={me.canProfile} canDraft={me.canDraft} editions={editions} />
                </Suspense>
              )}
            </div>
            <TimingBadge />
          </EditionNavContext>
        </ShellDataProvider>
      </ShellActionsContext>
    </ShellCtx>
  );
}

/** Thin indeterminate bar at the top of the viewport while a page or a date change loads. */
function ProgressBar() {
  return (
    <div role="progressbar" aria-label="Memuat data" className="fixed inset-x-0 top-0 z-[95] h-0.5 overflow-hidden bg-accent-line/40">
      <div className="h-full w-1/3 animate-[olr-progress_1.1s_var(--ease-in-out)_infinite] bg-accent-fg motion-reduce:w-full motion-reduce:animate-none" />
    </div>
  );
}

/**
 * The parts that read the URL (inside Suspense for the static build): clears the optimistic date once the URL has
 * it, renders the "Memuat …" pill, warms every module for the selected edition (/api/olr/bundle) and prefetches
 * as a fallback: links on hover/focus/click, the current page's previous and next edition once it has loaded.
 */
function NavAssist({
  dates,
  pending,
  clearPending,
  dim,
  pendingLabel,
}: {
  dates: string[];
  pending: PendingNav | null;
  clearPending: () => void;
  dim: boolean;
  pendingLabel?: string;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const qs = search.toString();

  // Optimistic date → real URL: drop it when the URL has caught up (or after 15 s if navigation never happened).
  useEffect(() => {
    if (!pending) return;
    if (pending.search.toString() === qs) return clearPending();
    const t = setTimeout(clearPending, 15_000);
    return () => clearTimeout(t);
  }, [pending, qs, clearPending]);

  // Links anywhere in the shell: hover/focus queue a prefetch; a click starts it at once (parallel to the router).
  useEffect(() => {
    const hrefOf = (t: EventTarget | null) => (t instanceof Element ? t.closest("a[href]")?.getAttribute("href") : null);
    const warm = (e: Event) => {
      const href = hrefOf(e.target);
      if (href) prefetchHref(href);
    };
    const go = (e: Event) => {
      const href = hrefOf(e.target);
      if (href) prefetchHref(href, { priority: true });
    };
    document.addEventListener("pointerover", warm, { passive: true });
    document.addEventListener("focusin", warm);
    document.addEventListener("click", go, { capture: true });
    return () => {
      document.removeEventListener("pointerover", warm);
      document.removeEventListener("focusin", warm);
      document.removeEventListener("click", go, { capture: true });
    };
  }, []);

  // Warm every module's payload for the selected edition in ONE call (/api/olr/bundle): first after this page has
  // loaded and the browser is idle, again (debounced) when the date changes, and every 5 min while the tab is visible.
  const latest = dates[0];
  const api = olrPrefetchFor(qs ? `${pathname}?${qs}` : pathname);
  const loaded = useSyncExternalStore(subscribe, () => !!api && peek(api)?.data !== undefined, () => false);
  const pageReady = api === null || loaded;
  const sp0 = new URLSearchParams(qs);
  const bundleDate = sp0.has("r") || sp0.has("from") ? undefined : (sp0.get("d") ?? null); // ranges: no bundle
  const warmed = useRef(false);
  useEffect(() => {
    if (!pageReady || bundleDate === undefined) return;
    const run = () => {
      warmed.current = true;
      void warmOlrBundle(bundleDate);
    };
    if (!warmed.current && "requestIdleCallback" in window) {
      const id = requestIdleCallback(run, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const t = setTimeout(run, warmed.current ? 800 : 1500);
    return () => clearTimeout(t);
  }, [pageReady, bundleDate]);
  useEffect(() => {
    if (bundleDate === undefined) return;
    const t = setInterval(() => document.visibilityState === "visible" && void warmOlrBundle(bundleDate), 5 * 60_000);
    return () => clearInterval(t);
  }, [bundleDate]);

  // After this page has its payload for edition D: prefetch D-1 and D+1 (page + shell snapshot).
  useEffect(() => {
    if (!loaded || !latest) return;
    const sp = new URLSearchParams(qs);
    const state = resolveRange(sp, dates, { first: dates[dates.length - 1], latest });
    if (state.mode !== "day") return;
    const i = dates.indexOf(state.date);
    for (const date of [dates[i + 1], dates[i - 1]]) {
      if (i < 0 || !date) continue;
      prefetchHref(hrefWith(pathname, sp, { mode: "day", date }, latest));
      prefetchOlr(shellKey(`?d=${date}`));
    }
  }, [loaded, latest, dates, pathname, qs]);

  if (!dim) return null;
  const label = pendingLabel ?? (latest ? shortLabel(resolveRange(search, dates, { first: dates[dates.length - 1], latest })) : null);
  return (
    <div aria-live="polite" className="pointer-events-none sticky top-[calc(var(--topbar-h)+0.75rem)] z-30 flex h-0 justify-center">
      <span className="num inline-flex h-7 items-center gap-2 rounded-full border border-line bg-surface/95 px-3 text-xs font-semibold text-fg shadow-1 backdrop-blur">
        <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-accent-fg border-t-transparent" />
        Memuat{label ? ` ${label}` : ""}…
      </span>
    </div>
  );
}

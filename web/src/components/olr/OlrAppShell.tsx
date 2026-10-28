"use client";

import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { notFound, usePathname, useRouter } from "next/navigation";
import { AlertStrip } from "@/components/shell/AlertStrip";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { ShellActionsContext, type ShellActions } from "@/components/shell/ShellActions";
import { ShellDataProvider } from "@/components/shell/ShellData";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { pageTitle } from "@/lib/nav";
import { loginHref, olrFetch } from "@/lib/olr/client/core";
import { olrPost } from "@/lib/olr/client/olrPost";
import type { OlrShell } from "@/lib/olr/types";
import type { ShellSnapshot } from "@/lib/queries/shell";
import { rangeQuery } from "@/lib/range";
import type { Running } from "@/lib/running";
import { parseTheme } from "@/lib/theme";
import { TimingBadge } from "./TimingBadge";

const ShellCtx = createContext<OlrShell | null>(null);

/** The shell payload (user + capabilities, editions, running edition, unread) once loaded; null before. */
export const useOlrShell = () => useContext(ShellCtx);

const ACTIONS: ShellActions = {
  logout: async () => {
    await olrPost("/api/olr/logout").catch(() => null);
    // A full load on purpose: drops every cached payload and shell state of the signed-out user.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  },
  markRead: (id) => olrPost<{ result: boolean }>("/api/olr/actions/notifications", { id }).then((r) => r.result),
  markAllRead: (type) => olrPost<{ result: number }>("/api/olr/actions/notifications", { all: true, type }).then((r) => r.result),
};

/**
 * Client twin of components/shell/AppShell for the OLR build: the same Sidebar, TopBar (edition picker with ?d=/?r=,
 * search, status, bell, theme, account menu), AlertStrip and CommandPalette, fed by GET /api/olr/shell (once, then
 * again when the picker selects another date). The page renders in parallel and fetches its own payload.
 */
export function OlrAppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [shell, setShell] = useState<OlrShell | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seeded = useRef(new Map<string, ShellSnapshot>());

  const take = useCallback((s: OlrShell) => {
    const snap = s.snapshot as ShellSnapshot | null;
    if (snap) seeded.current.set(snap.status.date, snap);
    setShell(s);
  }, []);

  useEffect(() => {
    olrFetch<OlrShell>("GET", `/api/olr/shell${rangeQuery(new URLSearchParams(window.location.search))}`)
      .then((r) => (r.status === 401 ? router.replace(loginHref()) : r.data ? take(r.data) : setError(r.error)))
      .catch(() => setError("Server data tidak terjangkau."));
  }, [router, take]);

  // ShellDataProvider asks for each selected date once; the first comes from the initial shell call.
  const fetcher = useCallback(
    async (date: string) => {
      const hit = seeded.current.get(date);
      if (hit) return hit;
      const r = await olrFetch<OlrShell>("GET", `/api/olr/shell?d=${date}`);
      if (!r.data?.snapshot) throw new Error(r.error ?? "no snapshot");
      take(r.data);
      return r.data.snapshot as ShellSnapshot;
    },
    [take],
  );

  useEffect(() => {
    document.title = `${pageTitle(pathname)} · Bakom COMINT`;
  }, [pathname]);

  const editions = useMemo(() => shell?.editions ?? [], [shell]);
  const dates = useMemo(() => editions.map((e) => e.date), [editions]);
  const me = shell?.me;
  if (me && !me.isAdmin && (pathname === "/admin" || pathname.startsWith("/admin/"))) notFound();

  return (
    <ShellCtx value={shell}>
      <ShellActionsContext value={ACTIONS}>
        <ShellDataProvider initial={null} dates={dates} fetcher={fetcher}>
          <div className="min-h-dvh md:pl-[var(--rail-w)] xl:pl-[var(--sidebar-w)]">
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
            <main id="main" className="mx-auto w-full max-w-[var(--content-max)] px-4 pt-5 pb-16 md:px-6 md:pt-6">
              {error && (
                <p role="alert" className="mb-4 rounded-[var(--radius-sm)] bg-negative-soft px-3 py-2.5 text-sm font-semibold text-negative-fg">
                  Gagal memuat data shell: {error}
                </p>
              )}
              <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
            </main>
            {me && (
              <Suspense>
                <CommandPalette isAdmin={me.isAdmin} canProfile={me.canProfile} canDraft={me.canDraft} editions={editions} />
              </Suspense>
            )}
          </div>
          <TimingBadge />
        </ShellDataProvider>
      </ShellActionsContext>
    </ShellCtx>
  );
}

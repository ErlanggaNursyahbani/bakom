"use client";

import Link from "next/link";
import { Suspense, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Crown, LayoutDashboard, LogOut } from "lucide-react";
import { buttonClass, Chip, Skeleton } from "@/components/ui";
import { DatePicker, type DayKind } from "@/components/ui/DatePicker";
import { AlertStrip } from "@/components/shell/AlertStrip";
import { BrandMark, SealTile } from "@/components/shell/BrandMark";
import { ShellDataProvider } from "@/components/shell/ShellData";
import { cn } from "@/lib/cn";
import type { OlrShell } from "@/lib/olr/types";
import type { ShellSnapshot } from "@/lib/queries/shell";
import { hrefWith, rangeLabel, rangeQuery, type RangeState } from "@/lib/range";
import type { Running } from "@/lib/running";
import type { OlrStatus } from "./useOlr";

const NAV = [
  { href: "/olr-test", label: "Command Overview", icon: LayoutDashboard },
  { href: "/olr-test/presiden", label: "President Watch", icon: Crown },
] as const;

const arrowBtn =
  "inline-flex w-10 shrink-0 items-center justify-center text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg disabled:pointer-events-none disabled:opacity-50";

/** Same look as shell/Sidebar, with only the two test pages (links keep the date). */
function Sidebar({ active }: { active: string }) {
  const [query, setQuery] = useState("");
  return (
    <aside
      aria-label="Navigasi utama"
      onPointerEnter={() => setQuery(rangeQuery(new URLSearchParams(window.location.search)))}
      onFocus={() => setQuery(rangeQuery(new URLSearchParams(window.location.search)))}
      className="fixed inset-y-0 left-0 z-30 hidden w-[var(--rail-w)] flex-col border-r border-nav-line bg-[image:var(--nav-grad)] bg-nav px-3.5 pt-5 pb-4 text-nav-fg md:flex xl:w-[var(--sidebar-w)]"
    >
      <div className="mb-5 border-b border-nav-line pb-4">
        <Link href="/olr-test" className="flex justify-center rounded-[var(--radius-md)] xl:justify-start xl:px-1.5">
          <BrandMark textClassName="hidden xl:block" />
        </Link>
      </div>
      <ul className="space-y-1">
        {NAV.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href + query}
              aria-current={active === href ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-[var(--radius-md)] px-3 text-sm font-semibold text-nav-fg-muted hover:bg-nav-hover hover:text-nav-fg",
                active === href && "bg-nav-active text-nav-active-fg",
              )}
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              <span className="hidden xl:inline">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-auto hidden border-t border-nav-line px-3 pt-4 text-xs leading-4 text-nav-fg-muted xl:block">
        Uji kecepatan pola OLR · UI di Vercel, data JSON dari iMac
      </p>
    </aside>
  );
}

/** Prev/next + calendar, like shell/EditionPicker, but it changes the URL with pushState and refetches JSON. */
function DateNav({
  shell,
  state,
  dayOnly,
  onGo,
}: {
  shell: OlrShell;
  state: RangeState;
  dayOnly: boolean;
  onGo: (href: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const editions = shell.editions;
  const days = useMemo(() => new Map<string, DayKind>(editions.map((e) => [e.date, e.complete ? "complete" : "auto"])), [editions]);
  if (editions.length === 0) return null;
  const latest = editions[0].date;
  const running = shell.running as Running | null;
  const day = state.mode === "day" ? state.date : state.to;
  const i = editions.findIndex((e) => e.date === day);
  const older = i >= 0 ? editions[i + 1]?.date : undefined;
  const newer = i > 0 ? editions[i - 1]?.date : undefined;
  const go = (s: RangeState) => {
    setOpen(false);
    const next: RangeState = dayOnly && s.mode === "range" ? { mode: "day", date: s.to } : s;
    onGo(hrefWith(window.location.pathname, new URLSearchParams(window.location.search), next, latest));
  };
  return (
    <div className="inline-flex h-10 max-w-full min-w-0 items-stretch overflow-hidden rounded-[var(--radius-md)] border border-accent-line bg-surface text-fg shadow-1">
      <button type="button" disabled={!older} onClick={() => older && go({ mode: "day", date: older })} aria-label="Edisi sebelumnya" className={cn(arrowBtn, "border-r border-line")}>
        <ChevronLeft aria-hidden className="size-4" />
      </button>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex min-w-0 flex-1 items-center gap-2 px-3 font-display text-sm font-bold hover:bg-sunken"
      >
        <CalendarDays aria-hidden className="size-4 shrink-0 text-accent-fg" />
        <span className="num truncate">{rangeLabel(state)}</span>
        {state.mode === "day" && state.date === latest && <Chip>Terbaru</Chip>}
      </button>
      <button type="button" disabled={!newer} onClick={() => newer && go({ mode: "day", date: newer })} aria-label="Edisi berikutnya" className={cn(arrowBtn, "border-l border-line")}>
        <ChevronRight aria-hidden className="size-4" />
      </button>
      <DatePicker open={open} onClose={() => setOpen(false)} days={days} value={state} latest={latest} running={running} onChange={go} anchorRef={trigger} />
    </div>
  );
}

const inputCls =
  "h-11 w-full rounded-[var(--radius-md)] border border-line-strong bg-sunken px-3 text-base text-fg shadow-1 transition-colors duration-[var(--dur-fast)] hover:border-accent-line focus-visible:border-accent";

/** Shown on 401: POST /api/olr/login (sets the session cookie through the rewrite), then refetch. */
function LoginCard({ onDone }: { onDone: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      const r = await fetch("/api/olr/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: f.get("email"), password: f.get("password"), remember: f.get("remember") === "on" }),
      });
      const body = (await r.json().catch(() => null)) as { next?: string; error?: string } | null;
      if (!r.ok) setError(body?.error ?? `Gagal masuk (HTTP ${r.status}).`);
      else if (body?.next !== "done") setError("Akun ini perlu MFA; halaman uji ini hanya mendukung mode demo tanpa MFA.");
      else onDone();
    } catch {
      setError("Server data tidak terjangkau.");
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center px-4 py-10">
      <div className="mb-6 flex justify-center">
        <SealTile size={76} />
      </div>
      <div className="rounded-[var(--radius-lg)] border border-accent-line bg-surface-2 p-6 shadow-[var(--glow),var(--shadow-3)] md:p-8">
        <h1 className="font-display text-[26px] leading-8 font-black text-fg">Masuk · uji OLR</h1>
        <p className="mt-1 mb-6 text-sm text-fg-muted">UI dari Vercel; login dan data lewat /api/olr ke server uji di iMac.</p>
        <form onSubmit={submit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="block font-display text-xs font-extrabold tracking-[0.12em] text-fg-muted uppercase">Email</span>
            <input name="email" type="email" required autoComplete="username" className={inputCls} />
          </label>
          <label className="block space-y-1.5">
            <span className="block font-display text-xs font-extrabold tracking-[0.12em] text-fg-muted uppercase">Kata sandi</span>
            <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
          </label>
          <label className="flex min-h-10 items-center gap-2.5 text-sm text-fg-muted">
            <input type="checkbox" name="remember" className="size-4 accent-[var(--brand)]" />
            Ingat saya
          </label>
          {error && (
            <p role="alert" className="rounded-[var(--radius-sm)] bg-negative-soft px-3 py-2.5 text-sm font-semibold text-negative-fg">
              {error}
            </p>
          )}
          <button type="submit" disabled={pending} aria-busy={pending || undefined} className={buttonClass("primary", "md", "h-11 w-full")}>
            {pending ? "Memeriksa…" : "Masuk"}
          </button>
        </form>
      </div>
    </main>
  );
}

/** First load: the page's outline in skeletons (BLUF, KPI row, map, list). */
export function PageSkeletonOlr() {
  return (
    <div className="space-y-6 md:space-y-8" aria-busy>
      <Skeleton className="h-40 w-full rounded-[var(--radius-lg)]" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-[var(--radius-lg)]" />
        ))}
      </div>
      <Skeleton className="h-[32rem] w-full rounded-[var(--radius-lg)]" />
      <Skeleton className="h-72 w-full rounded-[var(--radius-lg)]" />
    </div>
  );
}

/**
 * Client-side AppShell stand-in for the test pages: sidebar, top bar (title, date nav, round-trip time, user,
 * logout), live-alert ticker, then the page. Handles the 401 → login and the loading states.
 */
export function OlrFrame({
  active,
  title,
  status,
  busy,
  error,
  ms,
  shell,
  state,
  dayOnly = false,
  onGo,
  reload,
  children,
}: {
  active: string;
  title: string;
  status: OlrStatus;
  busy: boolean;
  error: string | null;
  ms: number | null;
  shell: OlrShell | null;
  state: RangeState | null;
  dayOnly?: boolean;
  onGo: (href: string) => void;
  reload: () => void;
  children: ReactNode;
}) {
  if (status === "login") return <LoginCard onDone={reload} />;
  const snap = shell?.snapshot as ShellSnapshot | null | undefined;
  async function logout() {
    await fetch("/api/olr/logout", { method: "POST" }).catch(() => null);
    reload();
  }
  return (
    <div className="min-h-dvh md:pl-[var(--rail-w)] xl:pl-[var(--sidebar-w)]">
      <Sidebar active={active} />
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex min-h-14 w-full max-w-[var(--content-max)] flex-wrap items-center gap-3 px-4 py-2 md:px-6">
          <p className="font-display text-md font-black text-fg">{title}</p>
          <span className="meta">uji OLR</span>
          <div className="ml-auto flex min-w-0 flex-wrap items-center gap-3">
            {shell && state && <DateNav shell={shell} state={state} dayOnly={dayOnly} onGo={onGo} />}
            <span className="num text-xs text-fg-subtle" aria-live="polite">
              {busy ? "memuat…" : ms !== null ? `data ${ms} ms` : ""}
            </span>
            {shell && (
              <>
                <span className="hidden text-sm text-fg-muted lg:inline">{shell.me.name}</span>
                <button type="button" onClick={logout} className={buttonClass("ghost", "sm")}>
                  <LogOut aria-hidden className="size-4" />
                  Keluar
                </button>
              </>
            )}
          </div>
        </div>
        {busy && <div aria-hidden className="h-0.5 w-full animate-pulse bg-accent" />}
      </header>
      {snap && (
        <ShellDataProvider key={snap.status.date} initial={snap} dates={[snap.status.date]}>
          <Suspense>
            <AlertStrip />
          </Suspense>
        </ShellDataProvider>
      )}
      <main id="main" className="mx-auto w-full max-w-[var(--content-max)] px-4 pt-5 pb-16 md:px-6 md:pt-6">
        {error && (
          <p role="alert" className="mb-4 rounded-[var(--radius-sm)] bg-negative-soft px-3 py-2.5 text-sm font-semibold text-negative-fg">
            Gagal memuat data: {error}
          </p>
        )}
        {status === "loading" ? <PageSkeletonOlr /> : <div className={cn("transition-opacity", busy && "opacity-60")}>{children}</div>}
      </main>
    </div>
  );
}

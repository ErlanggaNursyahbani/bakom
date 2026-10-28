"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Bell, BellOff, CheckCheck, X } from "lucide-react";
import { Chip, type ChipTone } from "@/components/ui/Chip";
import { cn } from "@/lib/cn";
import {
  NOTIFICATION_TYPES,
  TYPE_LABEL,
  groupByDay,
  parseType,
  relTime,
  type NotificationFeed,
  type NotificationItem,
  type NotificationType,
} from "@/lib/notifications";
import { useShellActions } from "@/components/shell/ShellActions";

const POLL_MS = 60_000;

const TONE: Record<NotificationType, ChipTone> = {
  isu: "negative",
  sistem: "negative",
  laporan: "gold",
  akun: "neutral",
};

const iconBtn =
  "relative inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line aria-expanded:bg-sunken aria-expanded:text-fg";

/** Top-bar bell + notification popover (sheet below 768px). Unread count is server-rendered, then polled. */
export function NotificationBell({ initialUnread }: { initialUnread: number }) {
  const { markRead: markReadAction, markAllRead: markAllReadAction } = useShellActions();
  const router = useRouter();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [type, setType] = useState<NotificationType | null>(null);
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [failed, setFailed] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [announce, setAnnounce] = useState("");
  const [now, setNow] = useState(() => new Date());
  // Desktop anchor under the bell (viewport coords); null = full-height sheet below 768px.
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const unreadRef = useRef(initialUnread);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    const req = ++reqRef.current;
    const qs = new URLSearchParams({
      unread: unreadOnly ? "1" : "0",
      ...(type ? { type } : {}),
    });
    try {
      const res = await fetch(`/api/notifications?${qs}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as NotificationFeed;
      if (req !== reqRef.current) return; // a newer request (filter change) owns the panel
      if (data.unread > unreadRef.current) {
        const n = data.unread - unreadRef.current;
        setAnnounce(`${n} notifikasi baru belum dibaca`);
      }
      unreadRef.current = data.unread;
      setUnread(data.unread);
      setFeed(data);
      setFailed(false);
      setNow(new Date());
    } catch {
      if (req === reqRef.current) setFailed(true);
    }
  }, [unreadOnly, type]);

  // Fetch on open and on filter change.
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  // Poll while the tab is visible (also refreshes the bell dot when the panel is closed).
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void load();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  const inside = (node: Node | null) => !!node && (!!rootRef.current?.contains(node) || !!panelRef.current?.contains(node));

  // The panel is portalled to <body>: the top bar's backdrop-filter would trap a fixed sheet inside it.
  const place = useCallback(() => {
    const r = bellRef.current?.getBoundingClientRect();
    setPos(r && window.matchMedia("(min-width: 768px)").matches ? { top: r.bottom + 8, right: window.innerWidth - r.right } : null);
  }, []);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) bellRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onDown = (e: MouseEvent) => !inside(e.target as Node) && close(false);
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && close(true);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
    };
  }, [open, close, place]);

  const onPanelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const target = e.target as HTMLElement;
    if (target !== panelRef.current && !target.dataset.notifItem) return; // leave arrows to the select
    const items = [...(panelRef.current?.querySelectorAll<HTMLElement>("[data-notif-item]") ?? [])];
    if (items.length === 0) return;
    e.preventDefault();
    const i = items.indexOf(target);
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? items.length - 1
          : e.key === "ArrowDown"
            ? Math.min(i + 1, items.length - 1)
            : Math.max(i - 1, 0);
    items[next].focus();
  };

  const openItem = async (n: NotificationItem) => {
    if (!n.readAt) {
      const readAt = new Date().toISOString();
      setFeed(
        (f) =>
          f && {
            ...f,
            items: f.items.map((x) => (x.id === n.id ? { ...x, readAt } : x)),
          },
      );
      unreadRef.current = Math.max(0, unreadRef.current - 1);
      setUnread(unreadRef.current);
      await markReadAction(n.id).catch(() => false);
    }
    if (n.link) {
      close(false);
      router.push(n.link);
    }
  };

  const markAll = async () => {
    await markAllReadAction(type).catch(() => 0);
    await load();
  };

  const groups = feed ? groupByDay(feed.items, now) : [];
  const viewHasUnread = feed?.items.some((n) => !n.readAt) ?? false;

  return (
    // Popover semantics: tabbing out of the bell + panel closes it (React bubbles blur through the portal).
    <div ref={rootRef} onBlur={(e) => open && e.relatedTarget && !inside(e.relatedTarget) && close(false)}>
      <button
        ref={bellRef}
        type="button"
        onClick={() => {
          place();
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
        className={iconBtn}
      >
        <Bell aria-hidden className="size-5" />
        {unread > 0 && <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full bg-brand ring-2 ring-bg" />}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {announce}
      </span>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label="Notifikasi"
            tabIndex={-1}
            onKeyDown={onPanelKey}
            style={pos ?? undefined}
            className={cn(
              "fixed inset-0 z-40 flex flex-col bg-surface text-fg outline-none",
              "md:inset-auto md:max-h-[min(640px,calc(100dvh-var(--topbar-h)-24px))] md:w-[420px]",
              "md:origin-top-right md:animate-[rise-in_var(--dur-fast)_var(--ease-out)] md:rounded-[var(--radius-lg)] md:border md:border-line md:shadow-2",
            )}
          >
            <div className="flex items-center gap-3 px-5 pt-4 pb-3">
              <h2 className="flex-1 text-md font-bold text-fg">Notifikasi</h2>
              <UnreadSwitch checked={unreadOnly} onChange={setUnreadOnly} />
              <button type="button" onClick={() => close(true)} aria-label="Tutup notifikasi" className={cn(iconBtn, "-mr-2 md:hidden")}>
                <X aria-hidden className="size-5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pb-3">
              <select
                aria-label="Jenis notifikasi"
                value={type ?? ""}
                onChange={(e) => setType(parseType(e.target.value))}
                className="h-9 rounded-[var(--radius-sm)] border border-line-strong bg-surface pr-8 pl-2.5 text-sm font-semibold text-fg"
              >
                <option value="">Semua jenis</option>
                {NOTIFICATION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={markAll}
                disabled={!viewHasUnread}
                className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] px-2 text-sm font-semibold text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg disabled:pointer-events-none disabled:opacity-50"
              >
                <CheckCheck aria-hidden className="size-4" />
                Tandai semua dibaca
              </button>
            </div>
            <div className="h-px bg-line" />

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
              {failed && !feed ? (
                <div role="alert" className="px-3 py-10 text-center">
                  <p className="text-sm font-semibold text-fg">Notifikasi gagal dimuat.</p>
                  <button
                    type="button"
                    onClick={() => void load()}
                    className="mt-2 text-sm font-semibold text-fg underline underline-offset-4"
                  >
                    Coba lagi
                  </button>
                </div>
              ) : !feed ? (
                <ul aria-label="Memuat notifikasi" className="space-y-2 p-2">
                  {[0, 1, 2].map((i) => (
                    <li key={i} className="shimmer h-20 rounded-[var(--radius-md)] bg-sunken" />
                  ))}
                </ul>
              ) : groups.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-12 text-center">
                  <BellOff aria-hidden className="size-6 text-fg-subtle" />
                  <p className="mt-3 text-base font-bold text-fg">Tidak ada notifikasi</p>
                  <p className="mt-1 max-w-[30ch] text-sm text-fg-subtle">
                    {unreadOnly || type
                      ? "Ubah filter untuk melihat notifikasi lain."
                      : "Peringatan isu, alur laporan, dan status sistem muncul di sini."}
                  </p>
                </div>
              ) : (
                groups.map((g) => (
                  <section key={g.label} aria-label={g.label} className="mb-2 last:mb-0">
                    <h3 className="eyebrow px-3 pt-2 pb-1.5">{g.label}</h3>
                    <ul className="space-y-0.5">
                      {g.items.map((n) => (
                        <li key={n.id}>
                          <Item n={n} now={now} onOpen={openItem} />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function Item({ n, now, onOpen }: { n: NotificationItem; now: Date; onOpen: (n: NotificationItem) => void }) {
  const { markRead: markReadAction } = useShellActions();
  const unread = !n.readAt;
  return (
    <a
      href={n.link ?? undefined}
      data-notif-item="1"
      tabIndex={0}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return void markReadAction(n.id).catch(() => false); // new tab: let the browser open it
        e.preventDefault();
        onOpen(n);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !n.link) onOpen(n); // an <a> without href doesn't activate on Enter
      }}
      className={cn(
        "block cursor-pointer rounded-[var(--radius-md)] px-3 py-3 transition-colors duration-[var(--dur-fast)]",
        unread ? "bg-brand/[0.06] hover:bg-brand/10 dark:bg-brand/[0.09] dark:hover:bg-brand/[0.14]" : "hover:bg-sunken",
      )}
    >
      <span className="flex items-start gap-2">
        <span className={cn("min-w-0 flex-1 text-sm text-fg", unread ? "font-bold" : "font-semibold")}>{n.title}</span>
        {unread && (
          <>
            <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />
            <span className="sr-only">(belum dibaca)</span>
          </>
        )}
      </span>
      {n.body && <span className="mt-1 line-clamp-2 block text-sm text-fg-muted">{n.body}</span>}
      <span className="mt-2 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-fg-subtle">
        {n.context && (
          <Chip tone={TONE[n.type]} className="max-w-56" title={n.context}>
            <span className="min-w-0 truncate">{n.context}</span>
          </Chip>
        )}
        <span>
          · {TYPE_LABEL[n.type]} · <time dateTime={n.createdAt}>{relTime(n.createdAt, now)}</time>
        </span>
      </span>
    </a>
  );
}

function UnreadSwitch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-sm)] px-1 text-sm font-semibold text-fg-muted hover:text-fg"
    >
      Belum dibaca
      <span
        aria-hidden
        className={cn(
          "relative h-6 w-10 rounded-full border transition-colors duration-[var(--dur-fast)]",
          checked ? "border-brand bg-brand" : "border-line-strong bg-sunken",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)]",
            checked ? "translate-x-4 bg-on-brand" : "bg-fg-subtle",
          )}
        />
      </span>
    </button>
  );
}

"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Command, Search } from "lucide-react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { StatusChip, type ChipTone } from "@/components/ui/Chip";
import { fmtDate, fmtTime } from "@/lib/format";
import { pageContext } from "@/lib/nav";
import type { Running } from "@/lib/running";
import type { Theme } from "@/lib/theme";
import { LEVEL_LABEL, type Level } from "@/lib/viral";
import { BrandMark } from "./BrandMark";
import { OPEN_PALETTE_EVENT } from "./CommandPalette";
import { EditionPicker, type EditionOption } from "./EditionPicker";
import { MobileNav } from "./MobileNav";
import { ProfileMenu } from "./ProfileMenu";
import { ThemeToggle } from "./ThemeToggle";

/** National status of the latest edition (server-derived; the chips carry their own date). */
export interface ShellStatus {
  date: string;
  /** ISO instant the latest edition's data runs to. */
  asOf: string | null;
  level: Level | null;
}

export interface TopBarProps {
  user: { name: string; email: string; role: "admin" | "user" };
  editions: EditionOption[];
  /** The edition still collecting (server clock), labelled "berjalan". */
  running: Running | null;
  theme: Theme;
  /** Unread notifications, server-rendered; the bell polls after hydration. */
  unread: number;
  status: ShellStatus | null;
}

const LEVEL_TONE: Record<Level, ChipTone> = { waspada: "gold", siaga: "negative", krisis: "negative" };

const openPalette = () => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
const noSubscribe = () => () => {};
const platformMod = () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl");

const iconBtn =
  "inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line";

/** Status chips: national level of the latest edition + how fresh its data is. */
function StatusChips({ status, running }: { status: ShellStatus; running: Running | null }) {
  const live = running?.date === status.date;
  const day = live ? "hari ini" : fmtDate(status.date, "d MMM");
  return (
    <>
      {status.level && (
        <StatusChip tone={LEVEL_TONE[status.level]} title={`Level nasional edisi ${day}`}>
          {LEVEL_LABEL[status.level]} · {day}
        </StatusChip>
      )}
      {status.asOf && (
        <StatusChip tone={live ? "accent" : "neutral"} title="Data terbaru yang sudah masuk (WIB)">
          <span className="num">Data {live ? fmtTime(status.asOf) : `${fmtDate(status.asOf, "d MMM")} ${fmtTime(status.asOf)}`}</span>
        </StatusChip>
      )}
    </>
  );
}

/**
 * Sticky top bar: eyebrow "MODUL · <section>" + module title (from the path), search (⌘K), date chooser,
 * status chips, notifications, theme, profile. The page's own takeaway stays the h1.
 */
export function TopBar({ user, editions, running, theme, unread, status }: TopBarProps) {
  const ctx = pageContext(usePathname());
  // "⌘ K" on Apple platforms, "Ctrl K" elsewhere; the server renders "Ctrl".
  const mod = useSyncExternalStore(noSubscribe, platformMod, () => "Ctrl");

  return (
    <header className="sticky top-0 z-20 flex h-[var(--topbar-h)] items-center gap-2 border-b border-line bg-bg/85 px-4 backdrop-blur-md md:gap-3 md:px-6">
      <MobileNav isAdmin={user.role === "admin"} editions={editions} running={running} theme={theme} />
      <span className="hidden shrink-0 min-[420px]:inline md:hidden [&_img]:size-9">
        <BrandMark compact />
      </span>
      <div className="min-w-0 flex-1 md:min-w-36">
        <p className="eyebrow truncate">{ctx.eyebrow}</p>
        <p className="truncate font-display text-base leading-6 font-black text-fg sm:text-lg xl:text-xl xl:leading-7">{ctx.title}</p>
      </div>
      <button
        type="button"
        onClick={openPalette}
        aria-keyshortcuts="Control+K Meta+K"
        className="hidden h-10 shrink-0 items-center gap-2 rounded-[var(--radius-md)] border border-line-strong bg-surface pr-1.5 pl-3 font-display text-sm font-bold text-fg shadow-1 transition-colors duration-[var(--dur-fast)] hover:border-accent-line hover:bg-surface-2 min-[1600px]:inline-flex"
      >
        <Command aria-hidden className="size-4 text-fg-muted" />
        Cari perintah
        <kbd className="num inline-flex h-7 items-center rounded-[var(--radius-sm)] border border-line bg-sunken px-1.5 text-xs text-fg-muted">
          {mod} K
        </kbd>
      </button>
      <button type="button" aria-label="Cari perintah" onClick={openPalette} className={`${iconBtn} min-[1600px]:hidden`}>
        <Search aria-hidden className="size-5" />
      </button>
      <div className="hidden min-w-0 shrink sm:block">
        <EditionPicker editions={editions} running={running} />
      </div>
      {status && (
        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          <StatusChips status={status} running={running} />
        </div>
      )}
      <NotificationBell initialUnread={unread} />
      <span className="hidden sm:inline-flex">
        <ThemeToggle initial={theme} />
      </span>
      <ProfileMenu {...user} />
    </header>
  );
}

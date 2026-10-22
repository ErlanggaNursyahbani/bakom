"use client";

import { useSyncExternalStore } from "react";
import { Search } from "lucide-react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import type { Running } from "@/lib/running";
import type { Theme } from "@/lib/theme";
import { BrandMark } from "./BrandMark";
import { OPEN_PALETTE_EVENT } from "./CommandPalette";
import { EditionPicker, type EditionOption } from "./EditionPicker";
import { MobileNav } from "./MobileNav";
import { ProfileMenu } from "./ProfileMenu";
import { ThemeToggle } from "./ThemeToggle";

export interface TopBarProps {
  user: { name: string; email: string; role: "admin" | "user" };
  editions: EditionOption[];
  /** The edition still collecting (server clock), labelled "berjalan". */
  running: Running | null;
  theme: Theme;
  /** Unread notifications, server-rendered; the bell polls after hydration. */
  unread: number;
}

const iconBtn =
  "inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line";

const openPalette = () => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
const noSubscribe = () => () => {};
const platformMod = () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl");

export function TopBar({ user, editions, running, theme, unread }: TopBarProps) {
  // "⌘ K" on Apple platforms, "Ctrl K" elsewhere; the server renders "Ctrl".
  const mod = useSyncExternalStore(noSubscribe, platformMod, () => "Ctrl");

  return (
    <header className="sticky top-0 z-20 flex h-[var(--topbar-h)] items-center gap-2 border-b border-line bg-bg/90 px-4 backdrop-blur-md md:px-8">
      <MobileNav isAdmin={user.role === "admin"} editions={editions} running={running} theme={theme} />
      <span className="mr-1 md:hidden [&_img]:size-9">
        <BrandMark compact />
      </span>
      {/* Below 360px the seal alone carries the brand, so search + bell + profile fit without overflow. */}
      <span translate="no" className="text-base font-black tracking-[0.04em] text-fg max-[359px]:hidden md:hidden">
        COMINT
      </span>
      <div className="hidden min-w-0 sm:block">
        <EditionPicker editions={editions} running={running} />
      </div>
      <div className="flex-1" />
      <button
        type="button"
        onClick={openPalette}
        aria-keyshortcuts="Control+K Meta+K"
        className="hidden h-10 items-center gap-2 rounded-[var(--radius-md)] border border-line-strong bg-surface pr-1.5 pl-3 text-sm text-fg-subtle shadow-1 transition-colors duration-[var(--dur-fast)] hover:border-fg-subtle/50 hover:text-fg-muted md:inline-flex"
      >
        <Search aria-hidden className="size-4" />
        <span className="w-36 text-left lg:w-48">Cari isu, tokoh, menu…</span>
        <kbd className="num inline-flex h-7 items-center rounded-[var(--radius-sm)] border border-line bg-sunken px-1.5 text-xs text-fg-muted">
          {mod} K
        </kbd>
      </button>
      <button type="button" aria-label="Cari" onClick={openPalette} className={`${iconBtn} md:hidden`}>
        <Search aria-hidden className="size-5" />
      </button>
      <NotificationBell initialUnread={unread} />
      <span className="hidden items-center gap-1 sm:inline-flex">
        <ThemeToggle initial={theme} />
      </span>
      <span className="ml-1">
        <ProfileMenu {...user} />
      </span>
    </header>
  );
}

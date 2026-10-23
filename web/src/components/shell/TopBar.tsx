"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { pageTitle } from "@/lib/nav";
import type { Running } from "@/lib/running";
import type { Theme } from "@/lib/theme";
import { BrandMark } from "./BrandMark";
import { OPEN_PALETTE_EVENT } from "./CommandPalette";
import { EditionPicker, type EditionOption } from "./EditionPicker";
import { MobileNav } from "./MobileNav";
import { ProfileMenu } from "./ProfileMenu";
import { StatusMenu } from "./StatusMenu";
import { ThemeToggle } from "./ThemeToggle";

export interface TopBarProps {
  user: { name: string; email: string; role: string; isAdmin: boolean };
  editions: EditionOption[];
  /** The edition still collecting (server clock), labelled "berjalan". */
  running: Running | null;
  theme: Theme;
  /** Unread notifications, server-rendered; the bell polls after hydration. */
  unread: number;
}

const openPalette = () => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
const noSubscribe = () => () => {};
const platformMod = () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl");

/**
 * Sticky top bar (v4.3): module title · date chooser · Cari (⌘K) · status button (popover "Status & info paket",
 * follows the selected date) · notifications · theme · account menu. The page's own takeaway stays the h1.
 */
export function TopBar({ user, editions, running, theme, unread }: TopBarProps) {
  const title = pageTitle(usePathname());
  // "⌘ K" on Apple platforms, "Ctrl K" elsewhere; the server renders "Ctrl".
  const mod = useSyncExternalStore(noSubscribe, platformMod, () => "Ctrl");

  return (
    <header className="sticky top-0 z-20 flex h-[var(--topbar-h)] items-center gap-2 border-b border-line bg-bg/85 px-4 backdrop-blur-md md:gap-3 md:px-6">
      <MobileNav isAdmin={user.isAdmin} editions={editions} running={running} theme={theme} />
      <span className="hidden shrink-0 min-[420px]:inline md:hidden [&_img]:size-9">
        <BrandMark compact />
      </span>
      <p className="min-w-0 flex-1 truncate font-display text-base leading-6 font-black text-fg sm:text-lg xl:text-xl xl:leading-7">
        {title}
      </p>
      <div className="hidden min-w-0 shrink sm:block">
        <EditionPicker editions={editions} running={running} />
      </div>
      <button
        type="button"
        onClick={openPalette}
        aria-keyshortcuts="Control+K Meta+K"
        aria-label="Cari perintah"
        title={`Cari perintah (${mod} K)`}
        className="inline-flex h-10 shrink-0 items-center gap-2 rounded-[var(--radius-md)] text-fg-muted transition-colors duration-[var(--dur-fast)] hover:bg-sunken hover:text-fg active:bg-line max-lg:w-10 max-lg:justify-center lg:border lg:border-line-strong lg:bg-surface lg:pr-1.5 lg:pl-3 lg:shadow-1"
      >
        <Search aria-hidden className="size-5 lg:size-4" />
        <kbd aria-hidden className="num hidden h-7 items-center rounded-[var(--radius-sm)] border border-line bg-sunken px-1.5 text-xs text-fg-muted lg:inline-flex">
          {mod} K
        </kbd>
      </button>
      <StatusMenu running={running} />
      <NotificationBell initialUnread={unread} />
      <span className="hidden sm:inline-flex">
        <ThemeToggle initial={theme} />
      </span>
      <ProfileMenu name={user.name} email={user.email} role={user.role} />
    </header>
  );
}

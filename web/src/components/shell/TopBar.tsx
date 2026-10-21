"use client";

import { Bell, Search } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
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
  theme: Theme;
}

export function TopBar({ user, editions, theme }: TopBarProps) {
  const iconBtn =
    "inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] text-fg-muted hover:bg-sunken hover:text-fg";
  return (
    <header className="sticky top-0 z-20 flex h-[var(--topbar-h)] items-center gap-2 border-b border-line bg-bg/90 px-4 backdrop-blur md:px-8">
      <MobileNav isAdmin={user.role === "admin"} editions={editions} theme={theme} />
      <span className="mr-1 lg:hidden">
        <BrandMark compact />
      </span>
      <div className="hidden sm:block">
        <EditionPicker editions={editions} />
      </div>
      <div className="flex-1" />
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
        className="hidden h-10 items-center gap-2 rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-sm text-fg-subtle hover:bg-sunken md:inline-flex"
      >
        <Search aria-hidden className="size-4" />
        <span className="w-40 text-left">Cari…</span>
        <kbd className="num rounded border border-line bg-sunken px-1.5 text-xs">⌘K</kbd>
      </button>
      <button
        type="button"
        aria-label="Cari"
        onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
        className={`${iconBtn} md:hidden`}
      >
        <Search aria-hidden className="size-5" />
      </button>
      <span className="hidden sm:inline-flex">
        <Tooltip content="Belum ada notifikasi" side="bottom">
        <button type="button" aria-label="Notifikasi (belum ada)" className={iconBtn}>
          <Bell aria-hidden className="size-5" />
          </button>
        </Tooltip>
        <ThemeToggle initial={theme} />
      </span>
      <ProfileMenu {...user} />
    </header>
  );
}

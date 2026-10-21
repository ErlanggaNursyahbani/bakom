"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { ADMIN_NAV, PRODUCT_NAV, isActive, type NavItem } from "@/lib/nav";

/** Sidebar / mobile-sheet navigation. Keeps the selected edition (?d=) across menus. */
export function NavLinks({ isAdmin, onNavigate }: { isAdmin: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const d = useSearchParams().get("d");
  const withDate = (href: string) => (d ? `${href}?d=${encodeURIComponent(d)}` : href);

  const renderItem = (item: NavItem) => {
    const active = isActive(pathname, item.href);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={withDate(item.href)}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-10 items-center gap-3 rounded-[var(--radius-md)] px-3 text-base font-semibold",
            "transition-colors duration-[var(--dur-fast)]",
            active ? "bg-brand text-on-brand shadow-1" : "text-fg-muted hover:bg-sunken hover:text-fg",
          )}
        >
          <Icon aria-hidden className="size-5 shrink-0" />
          {item.label}
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Menu utama" className="flex flex-col gap-6">
      <ul className="flex flex-col gap-1">{PRODUCT_NAV.map(renderItem)}</ul>
      {isAdmin && (
        <div>
          <p className="eyebrow mb-2 px-3">Sistem</p>
          <ul className="flex flex-col gap-1">{ADMIN_NAV.map(renderItem)}</ul>
        </div>
      )}
    </nav>
  );
}

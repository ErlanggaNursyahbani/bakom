"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { ADMIN_NAV, PRODUCT_NAV, isActive, type NavItem } from "@/lib/nav";
import { rangeQuery } from "@/lib/range";

/**
 * Navigation on the navy nav surface. Keeps the selected day or range (?d, ?r, ?from&to) across menus.
 * `collapsible`: icon-only rail from 768px, full labels from 1280px (labels stay in the a11y tree).
 */
export function NavLinks({
  isAdmin,
  onNavigate,
  collapsible = false,
}: {
  isAdmin: boolean;
  onNavigate?: () => void;
  collapsible?: boolean;
}) {
  const pathname = usePathname();
  const query = rangeQuery(useSearchParams());
  const withDate = (href: string) => `${href}${query}`;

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
            "group/nav relative flex h-11 items-center gap-3 rounded-[var(--radius-md)] px-3 text-base font-semibold",
            "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)] focus-visible:outline-nav-accent",
            collapsible && "justify-center xl:justify-start",
            active
              ? "bg-nav-active text-nav-active-fg shadow-1"
              : "text-nav-fg-muted hover:bg-nav-hover hover:text-nav-fg active:bg-nav-line",
          )}
        >
          <Icon aria-hidden className="size-5 shrink-0" strokeWidth={active ? 2.25 : 1.75} />
          <span className={cn("truncate", collapsible && "sr-only xl:not-sr-only")}>{item.label}</span>
          {collapsible && (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-x-1 -translate-y-1/2 rounded-[var(--radius-sm)] bg-fg px-2.5 py-1.5",
                "text-xs font-semibold whitespace-nowrap text-bg opacity-0 shadow-2 xl:hidden",
                "transition-[opacity,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                "group-hover/nav:translate-x-0 group-hover/nav:opacity-100 group-focus-visible/nav:translate-x-0 group-focus-visible/nav:opacity-100",
              )}
            >
              {item.label}
            </span>
          )}
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Menu utama" className="flex flex-col gap-6">
      <ul className="flex flex-col gap-1">{PRODUCT_NAV.map(renderItem)}</ul>
      {isAdmin && (
        <div className="border-t border-nav-line pt-5">
          <p
            className={cn(
              "mb-2 px-3 text-xs font-bold tracking-[0.08em] text-nav-fg-muted uppercase",
              collapsible && "sr-only xl:not-sr-only",
            )}
          >
            Sistem
          </p>
          <ul className="flex flex-col gap-1">{ADMIN_NAV.map(renderItem)}</ul>
        </div>
      )}
    </nav>
  );
}

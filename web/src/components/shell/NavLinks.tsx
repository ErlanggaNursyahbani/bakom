"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { ADMIN_NAV, PRODUCT_NAV, SYSTEM_NAV, isActive, type NavItem } from "@/lib/nav";
import { rangeQuery } from "@/lib/range";
import { useShellSnapshot } from "./ShellData";

/**
 * Navigation on the navy nav surface: "Modul utama" (numbered 1–8, red dot = Siaga/Krisis signal on the selected date) and "Sistem" (Knowledge Management, plus the
 * admin items for admins). Keeps the selected day or range (?d, ?r, ?from&to) across menus.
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
  const signals = useShellSnapshot().snap?.signals ?? [];
  const textOnly = collapsible ? "sr-only xl:not-sr-only" : undefined;

  const renderItem = (item: NavItem, n?: number) => {
    const active = isActive(pathname, item.href);
    const alert = signals.includes(item.href);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={`${item.href}${query}`}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "group/nav relative flex min-h-11 items-center gap-3 rounded-[var(--radius-md)] border px-3 py-2 font-display text-sm leading-[18px] font-bold",
            "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)] focus-visible:outline-nav-accent",
            collapsible && "justify-center xl:justify-start",
            active
              ? "border-[color:var(--accent-line)] bg-[linear-gradient(90deg,var(--nav-active-bg),transparent)] text-nav-active-fg shadow-[var(--glow)]"
              : "border-transparent text-nav-fg-muted hover:bg-nav-hover hover:text-nav-fg active:bg-nav-line",
          )}
        >
          <span className="relative shrink-0">
            <Icon aria-hidden className={cn("size-[18px]", active && "text-nav-accent")} strokeWidth={active ? 2.25 : 1.75} />
            {alert && <span aria-hidden className="absolute -top-1 -right-1 size-2 rounded-full bg-negative ring-2 ring-nav" />}
          </span>
          <span className={cn("min-w-0 flex-1", textOnly)}>
            {item.label}
            {alert && <span className="sr-only">, ada sinyal Siaga atau Krisis</span>}
          </span>
          {n !== undefined && (
            <span
              aria-hidden
              className={cn(
                "num h-5 min-w-5 shrink-0 items-center justify-center rounded-[5px] border px-1 text-xs leading-none",
                active ? "border-[color:var(--accent-line)] text-nav-accent" : "border-nav-line text-nav-fg-muted",
                collapsible ? "hidden xl:inline-flex" : "inline-flex",
              )}
            >
              {n}
            </span>
          )}
          {collapsible && (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-x-1 -translate-y-1/2 rounded-[var(--radius-sm)] bg-surface-2 px-2.5 py-1.5",
                "border border-line text-xs font-semibold whitespace-nowrap text-fg opacity-0 shadow-2 xl:hidden",
                "transition-[opacity,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                "group-hover/nav:translate-x-0 group-hover/nav:opacity-100 group-focus-visible/nav:translate-x-0 group-focus-visible/nav:opacity-100",
              )}
            >
              {n !== undefined && `${n} · `}
              {item.label}
            </span>
          )}
        </Link>
      </li>
    );
  };

  const groupLabel = (text: string) => (
    <p className={cn("mb-2 px-3 font-display text-xs font-extrabold tracking-[0.16em] text-nav-fg-muted uppercase", textOnly)}>
      {text}
    </p>
  );

  return (
    <nav aria-label="Menu utama" className="flex flex-col gap-5">
      <div>
        {groupLabel("Modul utama")}
        <ul className="flex flex-col gap-1">{PRODUCT_NAV.map((item, i) => renderItem(item, i + 1))}</ul>
      </div>
      <div className="border-t border-nav-line pt-4">
        {groupLabel("Sistem")}
        <ul className="flex flex-col gap-1">{[...SYSTEM_NAV, ...(isAdmin ? ADMIN_NAV : [])].map((item) => renderItem(item))}</ul>
      </div>
    </nav>
  );
}

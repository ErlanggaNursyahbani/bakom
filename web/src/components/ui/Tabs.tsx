"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";

export interface TabItem {
  value: string;
  label: string;
  count?: number | null;
}

export interface TabsProps {
  tabs: TabItem[];
  /** URL search param that stores the active tab. Default "tab". */
  param?: string;
  /** Tab used when the param is absent (its link removes the param). Defaults to the first tab. */
  defaultValue?: string;
  /** Accessible name for the tab list. */
  label: string;
  className?: string;
}

/**
 * URL-synced tabs: each tab is a link that sets `?<param>=<value>` (other params kept).
 * The page reads searchParams[param] on the server and renders the matching panel.
 */
export function Tabs({ tabs, param = "tab", defaultValue, label, className }: TabsProps) {
  const pathname = usePathname();
  const search = useSearchParams();
  const fallback = defaultValue ?? tabs[0]?.value;
  const current = search.get(param) ?? fallback;

  const hrefFor = (value: string) => {
    const p = new URLSearchParams(search.toString());
    if (value === fallback) p.delete(param);
    else p.set(param, value);
    const qs = p.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };

  return (
    <nav aria-label={label} className={cn("border-b border-line", className)}>
      <ul className="-mb-px flex gap-1 overflow-x-auto">
        {tabs.map((t) => {
          const active = t.value === current;
          return (
            <li key={t.value}>
              <Link
                href={hrefFor(t.value)}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-2 border-b-2 px-3 text-sm font-semibold whitespace-nowrap",
                  "transition-colors duration-[var(--dur-fast)]",
                  active ? "border-brand text-fg" : "border-transparent text-fg-muted hover:text-fg",
                )}
              >
                {t.label}
                {t.count !== undefined && t.count !== null && (
                  <span className="num rounded-full bg-sunken px-1.5 text-xs text-fg-muted">{fmtNumber(t.count)}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

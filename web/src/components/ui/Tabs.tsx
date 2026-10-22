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
  /**
   * "underline" (default) = page-level sections; "segmented" = compact filter inside a card/table header;
   * "steps" = numbered pills in a panel strip (use <StepTabs>).
   */
  variant?: "underline" | "segmented" | "steps";
  /** Anchor id, so a link elsewhere can jump to the tabs (`#id`). */
  id?: string;
  className?: string;
}

/**
 * URL-synced tabs: each tab is a link that sets `?<param>=<value>` (other params kept).
 * The page reads searchParams[param] on the server and renders the matching panel.
 */
export function Tabs({ tabs, param = "tab", defaultValue, label, variant = "underline", id, className }: TabsProps) {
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

  const segmented = variant === "segmented";
  if (variant === "steps") {
    return (
      <nav
        id={id}
        aria-label={label}
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-lg)] border border-line bg-panel px-3 py-2.5 md:px-4",
          className,
        )}
      >
        <p aria-hidden className="eyebrow shrink-0">
          {label}
        </p>
        <ol className="flex flex-wrap gap-1.5">
          {tabs.map((t, i) => {
            const active = t.value === current;
            return (
              <li key={t.value}>
                <Link
                  href={hrefFor(t.value)}
                  scroll={false}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "group/step inline-flex h-9 items-center gap-2 rounded-full border pr-3.5 pl-1.5 font-display text-sm font-bold whitespace-nowrap",
                    "transition-[color,background-color,border-color] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                    active
                      ? "border-accent-line bg-accent-soft text-fg shadow-[var(--glow)]"
                      : "border-transparent text-fg-muted hover:border-accent-line hover:bg-accent-soft hover:text-fg",
                  )}
                >
                  <span
                    className={cn(
                      "num inline-flex size-6 items-center justify-center rounded-full text-xs font-bold",
                      active ? "bg-brand text-on-brand" : "bg-neutral-soft text-fg-muted group-hover/step:text-accent-fg",
                    )}
                  >
                    {i + 1}
                  </span>
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
    );
  }
  return (
    <nav
      id={id}
      aria-label={label}
      className={cn(segmented ? "inline-flex max-w-full rounded-[var(--radius-md)] bg-sunken p-1" : "border-b border-line", className)}
    >
      <ul className={cn("flex overflow-x-auto", segmented ? "gap-0.5" : "-mb-px gap-1")}>
        {tabs.map((t) => {
          const active = t.value === current;
          return (
            <li key={t.value} className="shrink-0">
              <Link
                href={hrefFor(t.value)}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 font-display text-sm font-bold whitespace-nowrap",
                  "transition-[color,background-color,border-color,box-shadow] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
                  segmented
                    ? cn(
                        "h-9 rounded-[var(--radius-sm)] px-3 md:h-8",
                        active ? "bg-surface text-fg shadow-1" : "text-fg-muted hover:bg-surface/60 hover:text-fg",
                      )
                    : cn(
                        "h-11 border-b-2 px-3",
                        active ? "border-accent text-fg" : "border-transparent text-fg-muted hover:border-line-strong hover:text-fg",
                      ),
                )}
              >
                {t.label}
                {t.count !== undefined && t.count !== null && (
                  <span
                    className={cn(
                      "num rounded-full px-1.5 text-xs leading-5",
                      active ? "bg-brand text-on-brand" : "bg-line/70 text-fg-muted",
                    )}
                  >
                    {fmtNumber(t.count)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Numbered step pills in a panel strip (old "Alur Daily Brief Lite"), synced to `?<param>=`. `label` is both the
 * visible teal eyebrow and the nav's accessible name. The page renders the panel for the active step.
 */
export function StepTabs(props: Omit<TabsProps, "variant">) {
  return <Tabs {...props} variant="steps" />;
}

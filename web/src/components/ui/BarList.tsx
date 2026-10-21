import Link from "next/link";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";

export interface BarListItem {
  key: string;
  label: string;
  value: number | null;
  /** Preformatted value text (defaults to id-ID number). */
  display?: string;
  href?: string;
  /** Bar color token, default var(--chart-1). */
  color?: string;
  /** Secondary text under/after the label. */
  sublabel?: string;
}

export interface BarListProps {
  items: BarListItem[];
  /** Scale max; defaults to the largest value. Use 100 for percentages. */
  max?: number;
  className?: string;
  /** Accessible name for the list. */
  label: string;
}

/** Ranked horizontal bars (labels left, values right, tabular). Good for outlets, clusters, K/L. */
export function BarList({ items, max, className, label }: BarListProps) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value ?? 0));
  return (
    <ol aria-label={label} className={cn("space-y-2", className)}>
      {items.map((it) => {
        const pct = it.value === null ? 0 : Math.max(0, Math.min(100, (it.value / top) * 100));
        const row = (
          <>
            <span
              aria-hidden
              className="absolute inset-y-1 left-0 rounded-[var(--radius-sm)] opacity-[0.14] dark:opacity-25"
              style={{ width: `${pct}%`, background: it.color ?? "var(--chart-1)" }}
            />
            <span className="relative min-w-0 flex-1 truncate">
              <span className="font-semibold text-fg">{it.label}</span>
              {it.sublabel && <span className="ml-2 text-sm text-fg-subtle">{it.sublabel}</span>}
            </span>
            <span className="num relative shrink-0 text-sm font-semibold text-fg">
              {it.display ?? fmtNumber(it.value)}
            </span>
          </>
        );
        const cls = "relative flex h-9 items-center gap-3 overflow-hidden rounded-[var(--radius-sm)] px-2.5 text-sm";
        return (
          <li key={it.key}>
            {it.href ? (
              <Link
                href={it.href}
                className={cn(cls, "transition-colors duration-[var(--dur-fast)] hover:bg-sunken active:bg-line/60")}
              >
                {row}
              </Link>
            ) : (
              <div className={cls}>{row}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

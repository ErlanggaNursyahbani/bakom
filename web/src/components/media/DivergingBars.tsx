import Link from "next/link";
import { cn } from "@/lib/cn";
import { NO_DATA, fmtSigned } from "@/lib/format";
import { netTone } from "@/components/people/model";

export interface DivergingItem {
  key: string;
  label: string;
  sublabel?: string;
  /** −100..100 (Score Narasi / net). null = not measured. */
  value: number | null;
  href?: string;
}

const FILL = {
  positive: "bg-positive",
  negative: "bg-negative",
  neutral: "bg-neutral",
} as const;

/**
 * One diverging horizontal bar per item around a zero axis (−100..100, fixed so editions compare).
 * Server-rendered HTML: values are printed (text ink), so color is never the only signal; rows can link to a drawer.
 */
export function DivergingBars({
  items,
  label,
  compact,
  className,
}: {
  items: DivergingItem[];
  label: string;
  /** Narrower label column (for side cards). */
  compact?: boolean;
  className?: string;
}) {
  const labelW = compact ? "sm:w-32" : "sm:w-56";
  return (
    <ol aria-label={label} className={cn("space-y-1", className)}>
      {items.map((it) => {
        const v = it.value;
        const half = v === null ? 0 : Math.min(50, Math.abs(v) / 2);
        const body = (
          <>
            <span className={cn("min-w-0 sm:shrink-0", labelW)}>
              <span className="block truncate text-sm font-semibold text-fg">{it.label}</span>
              {it.sublabel && <span className="block truncate text-xs text-fg-subtle">{it.sublabel}</span>}
            </span>
            <span className="flex flex-1 items-center gap-3">
              <span aria-hidden className="relative h-3 flex-1">
                <span className="absolute inset-y-[-4px] left-1/2 w-px bg-line-strong" />
                {v !== null && (
                  <span
                    className={cn("absolute inset-y-0", FILL[netTone(v)], v >= 0 ? "rounded-r-[4px]" : "rounded-l-[4px]")}
                    style={v >= 0 ? { left: "50%", width: `${half}%` } : { right: "50%", width: `${half}%` }}
                  />
                )}
              </span>
              <span className="num w-12 shrink-0 text-right text-sm font-semibold text-fg" title={v === null ? NO_DATA : undefined}>
                {fmtSigned(v, { digits: 0 })}
              </span>
            </span>
          </>
        );
        const cls = "flex flex-col gap-1.5 rounded-[var(--radius-sm)] px-2 py-2 sm:flex-row sm:items-center sm:gap-4";
        return (
          <li key={it.key}>
            {it.href ? (
              <Link href={it.href} scroll={false} className={cn(cls, "transition-colors duration-[var(--dur-fast)] hover:bg-sunken")}>
                {body}
              </Link>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Axis caption under a DivergingBars group: −100 · 0 · +100 aligned to the bar track (desktop). */
export function DivergingAxis({ left = "Lebih negatif", right = "Lebih positif" }: { left?: string; right?: string }) {
  return (
    <div aria-hidden className="mt-2 flex items-center gap-4 px-2 text-xs text-fg-subtle">
      <span className="hidden sm:block sm:w-56 sm:shrink-0" />
      <span className="flex flex-1 items-center gap-3">
        <span className="flex flex-1 justify-between">
          <span>
            <span className="num">−100</span>
            <span className="hidden sm:inline"> · {left}</span>
          </span>
          <span className="num">0</span>
          <span>
            <span className="hidden sm:inline">{right} · </span>
            <span className="num">+100</span>
          </span>
        </span>
        <span className="w-12 shrink-0" />
      </span>
    </div>
  );
}

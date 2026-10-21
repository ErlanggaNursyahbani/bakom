import { cn } from "@/lib/cn";

export interface LegendItem {
  label: string;
  /** Any CSS color, normally a token: "var(--positive)", "var(--chart-1)". */
  color: string;
  /** "dot" (default), "line" for line series, "dash" for reference lines, "tick" for a hollow marker capsule. */
  shape?: "dot" | "line" | "dash" | "tick";
}

/** One legend per section (above the chart group), never one per card. */
export function SectionLegend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-fg-muted", className)}>
      {items.map((it) => (
        <li key={it.label} className="inline-flex items-center gap-1.5">
          {it.shape === "line" || it.shape === "dash" ? (
            <svg aria-hidden width="16" height="4" viewBox="0 0 16 4">
              <line
                x1="0"
                y1="2"
                x2="16"
                y2="2"
                stroke={it.color}
                strokeWidth="2"
                strokeDasharray={it.shape === "dash" ? "3 2" : undefined}
              />
            </svg>
          ) : it.shape === "tick" ? (
            <span aria-hidden className="mx-1 h-3.5 w-[3px] rounded-full bg-surface" style={{ boxShadow: `0 0 0 1px ${it.color}` }} />
          ) : (
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: it.color }} />
          )}
          {it.label}
        </li>
      ))}
    </ul>
  );
}

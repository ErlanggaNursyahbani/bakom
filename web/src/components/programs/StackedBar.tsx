import { cn } from "@/lib/cn";
import { fmtPercent } from "@/lib/format";

export interface Segment {
  key: string;
  label: string;
  /** Share 0–100. */
  value: number;
  color: string;
}

/**
 * 100% stacked bar (pro/kontra, positif/netral/negatif). Segments sit 2px apart on the surface;
 * labels + values are printed under the bar in segment order (text ink), so color is never the only signal;
 * the colour key itself is the page's one SectionLegend.
 */
export function StackedBar({ segments, label, className }: { segments: Segment[]; label: string; className?: string }) {
  const visible = segments.filter((s) => s.value > 0);
  return (
    <figure className={cn("space-y-2", className)}>
      <div
        role="img"
        aria-label={`${label}: ${segments.map((s) => `${s.label} ${fmtPercent(s.value)}`).join(", ")}`}
        className="flex h-2.5 gap-[2px]"
      >
        {visible.map((s, i) => (
          <span
            key={s.key}
            className={cn(i === 0 && "rounded-l-full", i === visible.length - 1 && "rounded-r-full")}
            style={{ flexGrow: s.value, background: s.color }}
          />
        ))}
      </div>
      <figcaption className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
        {segments.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-fg-muted">
            {s.label}
            <span className="num font-semibold text-fg">{fmtPercent(s.value, { digits: 0 })}</span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

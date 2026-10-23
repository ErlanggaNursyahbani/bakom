import { cn } from "@/lib/cn";

export interface SparklineProps {
  values: (number | null)[];
  width?: number;
  height?: number;
  /** Fixed domain (e.g. [0, 100] for VM). Defaults to the data min/max. */
  domain?: [number, number];
  /** Accessible summary, e.g. "VM 7 hari: 52 ke 74". Required: sparklines carry meaning. */
  label: string;
  className?: string;
}

/** Tiny trend line, pure SVG, colored by `currentColor` (set text-* on className). */
export function Sparkline({ values, width = 96, height = 28, domain, label, className }: SparklineProps) {
  // Gaps (null, or a missing/NaN entry in a sparse series) are skipped, never drawn as NaN.
  const pts = values
    .map((v, i) => ({ v, i }))
    .filter((p): p is { v: number; i: number } => typeof p.v === "number" && Number.isFinite(p.v));
  if (pts.length < 2) {
    return <span className={cn("text-xs text-fg-subtle", className)}>—</span>;
  }
  const [lo, hi] = domain ?? [Math.min(...pts.map((p) => p.v)), Math.max(...pts.map((p) => p.v))];
  const span = hi - lo || 1;
  const pad = 2;
  const x = (i: number) => pad + (i / (values.length - 1)) * (width - pad * 2);
  const y = (v: number) => height - pad - ((v - lo) / span) * (height - pad * 2);
  const d = pts.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  return (
    <svg
      role="img"
      aria-label={label}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("overflow-visible", className)}
    >
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last.i)} cy={y(last.v)} r="2.5" fill="currentColor" />
    </svg>
  );
}

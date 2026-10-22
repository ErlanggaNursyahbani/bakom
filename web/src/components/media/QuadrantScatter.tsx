import Link from "next/link";
import { cn } from "@/lib/cn";

export interface ScatterPoint {
  key: string;
  label: string;
  x: number;
  y: number;
  /** Mark colour (a token var). */
  color: string;
  /** Spoken + hover value text ("Score +12 · peringkat 3"). */
  value: string;
  href?: string;
}

interface Axis {
  min: number;
  max: number;
  /** Where the quadrant line sits. */
  split: number;
  label: string;
  /** y only: true puts `min` at the top (rank 1 on top). */
  invert?: boolean;
}

/**
 * Two-axis map with quadrant lines (old COMINT "Pemetaan media" / "Peta prioritas"). HTML-positioned so the
 * labels keep their 12px size on a phone; each point is a list item with its values in text (and a link when
 * `href` is set), so colour is never the only cue. Labels flip to the left of points near the right edge.
 */
export function QuadrantScatter({
  points,
  x,
  y,
  quadrants,
  label,
  className,
}: {
  points: ScatterPoint[];
  x: Axis;
  y: Axis;
  /** Corner captions: top-left, top-right, bottom-left, bottom-right. */
  quadrants: [string, string, string, string];
  label: string;
  className?: string;
}) {
  const px = (v: number) => ((v - x.min) / (x.max - x.min)) * 100;
  const py = (v: number) => {
    const t = (v - y.min) / (y.max - y.min);
    return (y.invert ? t : 1 - t) * 100;
  };
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  return (
    <figure className={cn("min-w-0", className)}>
      <div className="flex gap-2">
        <p className="label-caps flex w-5 shrink-0 items-center justify-center [writing-mode:vertical-rl] rotate-180">
          {y.label}
        </p>
        <div className="relative h-[340px] min-w-0 flex-1 rounded-[var(--radius-md)] border border-line bg-sunken/50 md:h-[420px]">
          <span
            aria-hidden
            className="absolute inset-y-0 w-px border-l border-dashed border-line-strong"
            style={{ left: `${clamp(px(x.split))}%` }}
          />
          <span
            aria-hidden
            className="absolute inset-x-0 h-px border-t border-dashed border-line-strong"
            style={{ top: `${clamp(py(y.split))}%` }}
          />
          {quadrants.map((q, i) => (
            <span
              key={q}
              aria-hidden
              className={cn(
                "absolute max-w-[45%] text-xs font-extrabold tracking-[0.06em] text-fg-subtle uppercase",
                i < 2 ? "top-2" : "bottom-2",
                i % 2 === 0 ? "left-3" : "right-3 text-right",
              )}
            >
              {q}
            </span>
          ))}
          {/* Inset so edge points and their labels stay inside the plot. */}
          <ul aria-label={label} className="absolute inset-x-4 inset-y-8">
            {points.map((p) => {
              const left = clamp(px(p.x));
              const flip = left > 62;
              const dot = (
                <>
                  <span
                    aria-hidden
                    className="size-3 shrink-0 rounded-full ring-2 ring-[var(--surface)]"
                    style={{ background: p.color }}
                  />
                  <span className="max-w-[9rem] truncate text-xs font-semibold text-fg">{p.label}</span>
                  <span className="sr-only">: {p.value}</span>
                </>
              );
              const cls = cn(
                "absolute flex -translate-y-1/2 items-center gap-1.5 whitespace-nowrap",
                flip ? "-translate-x-[calc(100%-6px)] flex-row-reverse" : "-translate-x-1.5",
              );
              const style = { left: `${left}%`, top: `${clamp(py(p.y))}%` };
              return (
                <li key={p.key} className={cls} style={style} title={`${p.label} · ${p.value}`}>
                  {p.href ? (
                    <Link
                      href={p.href}
                      className="flex items-center gap-1.5 rounded-full hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      style={{ flexDirection: "inherit" }}
                    >
                      {dot}
                    </Link>
                  ) : (
                    dot
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <figcaption className="mt-2 pl-7 text-center text-xs text-fg-subtle">{x.label}</figcaption>
    </figure>
  );
}

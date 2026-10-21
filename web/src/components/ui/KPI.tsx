import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/cn";
import { DASH, NO_DATA, fmtNumber, fmtSigned } from "@/lib/format";
import { CountUp } from "./Motion";

export interface KPIProps {
  label: string;
  /** Number (formatted id-ID) or preformatted string. null -> "—" with "Belum ada data". */
  value: number | string | null;
  /** Suffix after the value, e.g. "%" or "isu". */
  unit?: string;
  /** Change vs previous edition. */
  delta?: number | null;
  /** Which direction is good for this metric (colors the delta). Default "up". */
  good?: "up" | "down" | "none";
  /** Short context line under the value ("vs 19 Okt"). */
  hint?: ReactNode;
  /** Optional chip/visual next to the value. */
  adornment?: ReactNode;
  /** Layer 2: where clicking the KPI goes. */
  href?: string;
  digits?: number;
  /** "alert" = the one number that needs action today: tinted negative surface (never a side rail). */
  tone?: "default" | "alert";
  /** Count up from 0 on first render (numbers only). Default true. */
  animate?: boolean;
  className?: string;
}

const DELTA_TONE = {
  good: "bg-positive-soft text-positive-fg",
  bad: "bg-negative-soft text-negative-fg",
  flat: "bg-neutral-soft text-neutral-fg",
};

/** One headline number. A screen shows at most 4 (DESIGN.md). Inside <KPIRow> it becomes a cell of one band. */
export function KPI({
  label,
  value,
  unit,
  delta,
  good = "up",
  hint,
  adornment,
  href,
  digits,
  tone = "default",
  animate = true,
  className,
}: KPIProps) {
  const missing = value === null || value === undefined;
  const display = missing ? DASH : typeof value === "number" ? fmtNumber(value, { digits }) : value;
  const alert = tone === "alert";

  let deltaTone = DELTA_TONE.flat;
  if (delta !== null && delta !== undefined && delta !== 0 && good !== "none") {
    deltaTone = (good === "up" ? delta > 0 : delta < 0) ? DELTA_TONE.good : DELTA_TONE.bad;
  }
  const DeltaIcon = !delta ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;

  const body = (
    <>
      <p className={cn("text-sm font-semibold", alert ? "text-negative-fg" : "text-fg-muted")}>{label}</p>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className={cn(
            "num text-[32px] leading-none font-medium tracking-[-0.035em] md:text-[40px]",
            alert ? "text-negative-fg" : "text-fg",
          )}
          title={missing ? NO_DATA : undefined}
        >
          {typeof value === "number" && animate ? <CountUp value={value} digits={digits} text={display} /> : display}
          {!missing && unit && (
            <span className="ml-1 text-lg font-medium tracking-normal text-fg-muted md:text-xl">{unit}</span>
          )}
        </span>
        {adornment}
      </div>
      {(delta !== undefined || hint) && (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-subtle">
          {delta !== undefined && (
            <span
              className={cn(
                "num inline-flex h-6 items-center gap-0.5 rounded-full pr-2 pl-1.5 text-xs font-semibold",
                deltaTone,
              )}
            >
              <DeltaIcon aria-hidden className="size-3.5" />
              {fmtSigned(delta)}
            </span>
          )}
          {hint}
        </p>
      )}
    </>
  );

  const cls = cn(
    "group/kpi relative block rounded-[var(--radius-md)] border p-4 md:p-5",
    "bg-surface",
    // The tint is layered over the surface so the translucent dark-theme soft colour stays clean.
    alert
      ? "border-transparent bg-[linear-gradient(var(--negative-soft),var(--negative-soft))]"
      : "border-line shadow-1",
    href &&
      "transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)] hover:bg-sunken active:bg-line focus-visible:-outline-offset-2",
    className,
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
      <ArrowUpRight
        aria-hidden
        className="absolute top-4 right-4 size-4 text-fg-subtle opacity-0 transition-opacity duration-[var(--dur-fast)] group-hover/kpi:opacity-100 md:top-5 md:right-5"
      />
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/**
 * KPI band (Northbeam): one surface split by hairlines, not four floating cards.
 * 2 columns on mobile (an odd last cell spans both), one row of equal cells from 1024px.
 */
export function KPIRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-line bg-line shadow-1",
        "lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none",
        "[&>*]:rounded-none [&>*]:border-0 [&>*]:shadow-none",
        "[&>*:last-child:nth-child(odd)]:col-span-2 lg:[&>*:last-child:nth-child(odd)]:col-span-1",
        className,
      )}
    >
      {children}
    </div>
  );
}

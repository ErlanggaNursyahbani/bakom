import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/cn";
import { DASH, NO_DATA, fmtNumber, fmtSigned } from "@/lib/format";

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
  className?: string;
}

/** One headline number. A screen shows at most 4 (DESIGN.md). */
export function KPI({ label, value, unit, delta, good = "up", hint, adornment, href, digits, className }: KPIProps) {
  const missing = value === null || value === undefined;
  const display = missing ? DASH : typeof value === "number" ? fmtNumber(value, { digits }) : value;

  let deltaTone = "text-fg-subtle";
  if (delta !== null && delta !== undefined && delta !== 0 && good !== "none") {
    const isGood = good === "up" ? delta > 0 : delta < 0;
    deltaTone = isGood ? "text-positive-fg" : "text-negative-fg";
  }
  const DeltaIcon = !delta ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;

  const body = (
    <>
      <p className="text-sm font-semibold text-fg-muted">{label}</p>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="num text-2xl font-extrabold text-fg md:text-3xl" title={missing ? NO_DATA : undefined}>
          {display}
          {!missing && unit && <span className="ml-0.5 text-lg font-bold text-fg-muted">{unit}</span>}
        </span>
        {adornment}
      </div>
      {(delta !== undefined || hint) && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-fg-subtle">
          {delta !== undefined && (
            <span className={cn("num inline-flex items-center gap-0.5 font-semibold", deltaTone)}>
              <DeltaIcon aria-hidden className="size-4" />
              {fmtSigned(delta)}
            </span>
          )}
          {hint}
        </p>
      )}
    </>
  );

  const cls = cn(
    "block rounded-[var(--radius-md)] border border-line bg-surface p-4 shadow-1 md:p-5",
    href && "transition-colors duration-[var(--dur-fast)] hover:border-line-strong hover:bg-sunken/40",
    className,
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Responsive KPI row: 2 columns on mobile, up to 4 on desktop. */
export function KPIRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4", className)}>{children}</div>;
}

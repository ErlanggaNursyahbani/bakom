import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/cn";
import { DASH, NO_DATA, fmtNumber, fmtSigned } from "@/lib/format";
import type { Tier } from "@/lib/viral";
import { CountUp } from "./Motion";

/** Value colour + tinted surface. "alert" = the one number that needs action today (red). */
export type KpiTone = "default" | "alert" | "accent" | "gold" | "orange" | "blue" | "positive";

const TONE: Record<KpiTone, { value: string; surface: string }> = {
  default: { value: "text-fg", surface: "" },
  alert: { value: "text-negative-fg", surface: "bg-[linear-gradient(160deg,var(--negative-soft),transparent_70%)] border-negative/35" },
  accent: { value: "text-accent-fg", surface: "bg-[linear-gradient(160deg,var(--accent-soft),transparent_70%)] border-accent-line" },
  gold: { value: "text-gold-fg", surface: "bg-[linear-gradient(160deg,var(--gold-soft),transparent_70%)] border-gold/35" },
  orange: { value: "text-orange-fg", surface: "bg-[linear-gradient(160deg,var(--orange-soft),transparent_70%)] border-orange/35" },
  blue: { value: "text-blue-fg", surface: "bg-[linear-gradient(160deg,var(--blue-soft),transparent_70%)] border-blue/35" },
  positive: { value: "text-positive-fg", surface: "bg-[linear-gradient(160deg,var(--positive-soft),transparent_70%)] border-positive/35" },
};

/** VM tier → tone (Rendah plain, Sedang gold, Tinggi red), so a VM KPI reads like the meter. */
const TIER_TONE: Record<Tier, KpiTone> = { grey: "default", gold: "gold", red: "alert" };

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
  /** Colours the value and tints the card (never a side rail). "alert" = the one number that needs action. */
  tone?: KpiTone;
  /** VM tier of the value; overrides `tone` (Sedang gold, Tinggi red). */
  tier?: Tier | null;
  /** Count up from 0 on first render (numbers only). Default true. */
  animate?: boolean;
  className?: string;
}

const DELTA_TONE = {
  good: "bg-positive-soft text-positive-fg",
  bad: "bg-negative-soft text-negative-fg",
  flat: "bg-neutral-soft text-neutral-fg",
};

/** One headline number card (`KpiCard`): label, big mono value coloured by tone/tier, delta chip, hint. */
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
  tier,
  animate = true,
  className,
}: KPIProps) {
  const missing = value === null || value === undefined;
  const display = missing ? DASH : typeof value === "number" ? fmtNumber(value, { digits }) : value;
  const t = TONE[tier ? TIER_TONE[tier] : tone];

  let deltaTone = DELTA_TONE.flat;
  if (delta !== null && delta !== undefined && delta !== 0 && good !== "none") {
    deltaTone = (good === "up" ? delta > 0 : delta < 0) ? DELTA_TONE.good : DELTA_TONE.bad;
  }
  const DeltaIcon = !delta ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;

  const body = (
    <>
      <p className="font-display text-sm font-extrabold tracking-[0.02em] text-fg-muted">{label}</p>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className={cn("num text-[30px] leading-none font-bold tracking-[-0.03em] md:text-[34px]", t.value)}
          title={missing ? NO_DATA : undefined}
        >
          {typeof value === "number" && animate ? <CountUp value={value} digits={digits} text={display} /> : display}
          {!missing && unit && (
            <span className="ml-1.5 font-sans text-sm font-semibold tracking-normal text-fg-subtle">{unit}</span>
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
    "group/kpi relative block min-w-0 rounded-[var(--radius-lg)] border bg-surface p-4 shadow-1 md:p-5",
    // The tint is a gradient layered over the panel colour, so the translucent soft hue stays clean.
    t.surface || "bg-panel border-line",
    href &&
      "transition-[border-color,box-shadow] duration-[var(--dur-fast)] ease-[var(--ease-out)] hover:border-accent-line hover:shadow-[var(--glow)] focus-visible:-outline-offset-2",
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
 * KPI row (old COMINT `.g4`): separate tinted cards, 2 columns on mobile (an odd last card spans both),
 * one row of equal cards from 1024px.
 */
export function KPIRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 md:gap-4",
        "lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none",
        "[&>*:last-child:nth-child(odd)]:col-span-2 lg:[&>*:last-child:nth-child(odd)]:col-span-1",
        className,
      )}
    >
      {children}
    </div>
  );
}

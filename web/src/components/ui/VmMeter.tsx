import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import { DEFAULT_VIRAL_CONFIG, TIER_LABEL, tierOf, type Tier, type ViralConfig } from "@/lib/viral";

/** Tier → fill (DESIGN.md §5): Rendah neutral mark, Sedang gold, Tinggi negative. */
const TIER_FILL: Record<Tier, string> = {
  grey: "var(--neutral-mark)",
  gold: "var(--chart-2)",
  red: "var(--negative)",
};

/** Pure geometry of a meter: fill width and threshold ticks in % of 0–100. null when there is no VM. */
export function meterParts(vm: number | null | undefined, cfg: ViralConfig = DEFAULT_VIRAL_CONFIG) {
  const tier = tierOf(vm, cfg);
  if (tier === null || vm === null || vm === undefined) return null;
  return { pct: Math.max(0, Math.min(100, vm)), tier, fill: TIER_FILL[tier], ticks: [cfg.tierGoldMin, cfg.tierRedMin] };
}

export interface VmMeterProps {
  vm: number | null | undefined;
  cfg?: ViralConfig;
  /** sm: table cell / card row (value · bar · tier). md: under a KPI, bar with threshold labels. */
  size?: "sm" | "md";
  /** Hide the number when the VM is printed right next to the meter (KPI). */
  showValue?: boolean;
  className?: string;
}

/**
 * Viral Meter as a horizontal bar on a fixed 0–100 track, filled in the tier colour, with the
 * Sedang/Tinggi thresholds marked. The tier is also written out, so colour is never the only cue.
 * Spans only, so it can sit inside a <p> (KPI hint).
 */
export function VmMeter({ vm, cfg = DEFAULT_VIRAL_CONFIG, size = "sm", showValue = true, className }: VmMeterProps) {
  const m = meterParts(vm, cfg);
  if (!m) {
    return (
      <span className={cn("text-sm text-fg-subtle", className)} title="Belum ada data">
        VM —
      </span>
    );
  }
  const md = size === "md";
  return (
    <span
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={vm!}
      aria-valuetext={`Viral Meter ${fmtNumber(vm, { digits: 0 })}, ${TIER_LABEL[m.tier]}`}
      className={cn("flex w-full min-w-0 gap-2.5", md ? "items-start" : "items-center", className)}
    >
      {showValue && <span className="num w-[2.5ch] shrink-0 text-right text-sm font-bold text-fg">{fmtNumber(vm, { digits: 0 })}</span>}
      <span className={cn("relative block min-w-12 flex-1", md && "md:pb-4")}>
        <span className={cn("relative block overflow-hidden rounded-full bg-line", md ? "h-2.5" : "h-1.5")}>
          <span
            className="absolute inset-y-0 left-0 block rounded-full"
            style={{ width: `${m.pct}%`, background: m.fill }}
          />
        </span>
        {m.ticks.map((t) => (
          <span key={t} aria-hidden className="absolute top-0 block" style={{ left: `${t}%` }}>
            <span className={cn("block w-px -translate-x-1/2 -translate-y-[3px] bg-fg-subtle", md ? "h-4" : "h-3")} />
            {/* Threshold numerals collide on a narrow (phone) bar; the ticks stay. */}
            {md && <span className="num absolute top-4 hidden -translate-x-1/2 text-xs text-fg-subtle md:block">{t}</span>}
          </span>
        ))}
      </span>
      <span className={cn("w-[6ch] shrink-0 text-xs font-semibold text-fg-muted", md && "-mt-[3px]")}>{TIER_LABEL[m.tier]}</span>
    </span>
  );
}

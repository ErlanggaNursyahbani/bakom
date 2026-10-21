import Link from "next/link";
import { SectionLegend, type LegendItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import { TIER_LABEL, type ViralConfig } from "@/lib/viral";
import { issueAria, type IssueRow } from "@/components/issues/model";
import { TIER_COLOR } from "@/components/issues/parts";

export interface VmRankChartProps {
  rows: IssueRow[];
  cfg: Pick<ViralConfig, "tierGoldMin" | "tierRedMin">;
  hrefFor: (r: IssueRow) => string;
  /** Rows shown below md (the rest are hidden on phones). */
  mobileLimit?: number;
  className?: string;
}

const pct = (v: number) => `${Math.max(0, Math.min(100, v))}%`;

/**
 * Viral Meter ranking: horizontal bars on a fixed 0–100 scale, coloured by stored tier,
 * dashed tier thresholds, and a light tick at the previous VM. Server-rendered HTML (no chart lib):
 * each row is a link to the issue (layer 2) with a hover/focus tooltip.
 */
export function VmRankChart({ rows, cfg, hrefFor, mobileLimit = 6, className }: VmRankChartProps) {
  const ranked = rows.filter((r) => r.vm !== null).sort((a, b) => b.vm! - a.vm!);
  const hasPrev = ranked.some((r) => r.vmBefore !== null);
  const legend: LegendItem[] = [
    { label: `${TIER_LABEL.red} (> ${fmtNumber(cfg.tierRedMin)})`, color: TIER_COLOR.red },
    { label: `${TIER_LABEL.gold} (${fmtNumber(cfg.tierGoldMin)}–${fmtNumber(cfg.tierRedMin)})`, color: TIER_COLOR.gold },
    { label: `${TIER_LABEL.grey} (≤ ${fmtNumber(cfg.tierGoldMin)})`, color: TIER_COLOR.grey },
    ...(hasPrev ? [{ label: "VM edisi sebelumnya", color: "var(--fg-muted)", shape: "line" as const }] : []),
    { label: "Ambang tier", color: "var(--line-strong)", shape: "dash" as const },
  ];
  const ticks = [0, cfg.tierGoldMin, cfg.tierRedMin, 100];
  const top = ranked[0];
  const cols = "grid grid-cols-[minmax(0,1fr)_3.25rem] gap-x-3 sm:grid-cols-[8.5rem_minmax(0,1fr)_3.25rem]";

  return (
    <figure className={className}>
      <SectionLegend items={legend} />
      <ol aria-label="Peringkat Viral Meter" className="mt-4">
        {ranked.map((r, i) => (
          <li key={r.key} className={cn(i >= mobileLimit && "hidden md:block")}>
            <Link
              href={hrefFor(r)}
              aria-describedby={`vm-tip-${r.key}`}
              className={cn(
                cols,
                "group relative items-center rounded-[var(--radius-sm)] px-2",
                "transition-colors duration-[var(--dur-fast)] hover:bg-sunken",
              )}
            >
              <span className="col-span-2 truncate pt-2 text-sm font-semibold text-fg sm:col-span-1 sm:pt-0">
                {r.label}
              </span>{" "}
              <span aria-hidden className="relative h-8">
                {[cfg.tierGoldMin, cfg.tierRedMin].map((t) => (
                  <span key={t} className="absolute inset-y-0 border-l border-dashed border-line-strong" style={{ left: pct(t) }} />
                ))}
                <span
                  className="absolute top-1/2 left-0 h-3.5 -translate-y-1/2 rounded-r-[4px]"
                  style={{ width: pct(r.vm!), background: r.tier ? TIER_COLOR[r.tier] : TIER_COLOR.grey }}
                />
                {r.vmBefore !== null && (
                  <span
                    className="absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface ring-1 ring-fg-muted"
                    style={{ left: pct(r.vmBefore) }}
                  />
                )}
              </span>
              <span className="num text-right text-sm font-semibold text-fg">{fmtNumber(r.vm, { digits: 1 })}</span>
              <span
                id={`vm-tip-${r.key}`}
                role="tooltip"
                aria-hidden // read via the link's aria-describedby; keeps the link's name = visible "label VM"
                className={cn(
                  "pointer-events-none absolute right-14 bottom-full z-10 mb-1 hidden max-w-72 rounded-[var(--radius-sm)] bg-fg px-2.5 py-1.5",
                  "text-xs font-semibold text-bg shadow-2 group-hover:block group-focus-visible:block",
                )}
              >
                {issueAria(r)}
                {r.vmBefore !== null && ` · sebelumnya ${fmtNumber(r.vmBefore, { digits: 1 })}`}
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <div aria-hidden className={cn(cols, "mt-1 px-2")}>
        <span className="hidden sm:block" />
        <span className="relative h-5">
          {ticks.map((t) => (
            <span
              key={t}
              className={cn(
                "num absolute top-0 text-xs text-fg-subtle",
                t === 0 ? "left-0" : t === 100 ? "right-0" : "-translate-x-1/2",
              )}
              style={t === 0 || t === 100 ? undefined : { left: pct(t) }}
            >
              {fmtNumber(t)}
            </span>
          ))}
        </span>
      </div>
      <figcaption className="sr-only">
        {top
          ? `Viral Meter ${ranked.length} isu, skala 0–100. Tertinggi ${top.label} (${fmtNumber(top.vm, { digits: 1 })}).`
          : "Belum ada data Viral Meter."}
      </figcaption>
    </figure>
  );
}

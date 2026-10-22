import Link from "next/link";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import type { IssueSeries } from "@/lib/queries/range";
import { TIER_LABEL, type ViralConfig } from "@/lib/viral";
import { heatStep, vmByDay } from "@/components/issues/period";

type Cfg = Pick<ViralConfig, "tierGoldMin" | "tierRedMin">;

const NO_DATA_CELL = "border border-dashed border-line-strong";

/**
 * Viral Meter per issue × day on the --seq-1..6 ramp (Northbeam). A real <table>, so the values are its own
 * text alternative; a dashed empty cell means no snapshot that day, never zero. Server-rendered, no chart lib.
 */
export function VmHeatmap({
  series,
  days,
  cfg,
  hrefFor,
}: {
  series: IssueSeries[];
  days: string[];
  cfg: Cfg;
  hrefFor: (key: string) => string;
}) {
  return (
    <figure>
      <HeatLegend cfg={cfg} />
      {/* rtl scroller: a long range opens on its newest days; the table itself stays ltr. */}
      <div className="mt-4 overflow-x-auto [direction:rtl]">
        <table className="w-full table-fixed [direction:ltr] border-separate border-spacing-0.5" style={{ minWidth: `${7 + days.length * 1.75}rem` }}>
          <caption className="sr-only">Viral Meter per isu per hari, skala 0–100</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-[1] w-28 bg-surface sm:w-40">
                <span className="sr-only">Isu</span>
              </th>
              {days.map((d) => (
                <th key={d} scope="col" className="num pb-1 text-center text-xs font-medium text-fg-subtle">
                  <abbr title={fmtDate(d, "EEEE, d MMM yyyy")} className="no-underline">
                    {fmtDate(d, "d")}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {series.map((s) => (
              <tr key={s.key}>
                <th scope="row" className="sticky left-0 z-[1] bg-surface pr-2 text-left font-normal">
                  <Link
                    href={hrefFor(s.key)}
                    className="block truncate rounded-[var(--radius-sm)] py-1 text-sm font-semibold text-fg hover:underline"
                  >
                    {s.label}
                  </Link>
                </th>
                {vmByDay(s.points, days).map((vm, i) => {
                  const step = heatStep(vm, cfg);
                  const text = vm === null ? "tidak ada data" : `VM ${fmtNumber(vm, { digits: 1 })}`;
                  return (
                    <td
                      key={days[i]}
                      title={`${s.label} · ${fmtDate(days[i], "d MMM")}: ${text}`}
                      className={cn("h-7 rounded-[3px] hover:outline-2 hover:outline-fg", step === null && NO_DATA_CELL)}
                      style={step === null ? undefined : { background: `var(--seq-${step})` }}
                    >
                      <span className="sr-only">{text}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/** One legend for the section: the 6-step ramp grouped by tier, plus the no-data marker. */
function HeatLegend({ cfg }: { cfg: Cfg }) {
  const tiers = [
    { label: `${TIER_LABEL.grey} ≤ ${fmtNumber(cfg.tierGoldMin)}`, steps: [1, 2] },
    { label: TIER_LABEL.gold, steps: [3, 4] },
    { label: `${TIER_LABEL.red} > ${fmtNumber(cfg.tierRedMin)}`, steps: [5, 6] },
  ];
  return (
    <figcaption className="flex flex-wrap items-end gap-x-6 gap-y-3 text-xs font-semibold text-fg-muted">
      <span className="flex gap-3" aria-label="Skala Viral Meter per tier">
        {tiers.map((t) => (
          <span key={t.label} className="flex flex-col gap-1">
            <span className="flex gap-0.5">
              {t.steps.map((n) => (
                <span key={n} aria-hidden className="h-2.5 w-6 rounded-[2px]" style={{ background: `var(--seq-${n})` }} />
              ))}
            </span>
            <span className="num">{t.label}</span>
          </span>
        ))}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className={cn("h-2.5 w-6 rounded-[2px]", NO_DATA_CELL)} />
        Tidak ada data
      </span>
    </figcaption>
  );
}

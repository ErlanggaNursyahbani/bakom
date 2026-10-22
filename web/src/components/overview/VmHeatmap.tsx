import type { CSSProperties } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import type { IssueSeries } from "@/lib/queries/range";
import { TIER_LABEL, type ViralConfig } from "@/lib/viral";
import { vmByDay } from "@/components/issues/period";
import { byLatestVm, dayDeltas, heatFill, heatInk } from "./heat";

type Cfg = Pick<ViralConfig, "tierGoldMin" | "tierRedMin">;

const NO_DATA_CELL = "border border-dashed border-line-strong";
/** Day columns never grow past this (a 3-day range stays compact) nor shrink below the minimum (then it scrolls). */
const CELL_MAX_PX = 120;
const CELL_MIN_PX = 28;
const RAMP = "linear-gradient(to right, var(--seq-1), var(--seq-2), var(--seq-3), var(--seq-4), var(--seq-5), var(--seq-6))";

/**
 * Viral Meter per issue × day on a continuous --seq ramp (Northbeam), the value printed in each cell when the
 * cell is wide enough (≥ 2,75rem; always in title and the screen-reader text). A real <table>; a dashed cell
 * means no snapshot that day, never zero. Rows: highest latest VM first. Server-rendered, no chart lib.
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
  const short = days.length <= 7;
  return (
    <figure>
      <HeatLegend cfg={cfg} />
      {/* rtl scroller: a long range opens on its newest days; the table itself stays ltr and left-aligned. */}
      <div className="mt-4 overflow-x-auto [direction:rtl]">
        <table
          className="mr-auto table-fixed border-separate border-spacing-0.5 [direction:ltr]"
          style={{
            width: `min(100%, calc(10rem + ${days.length * CELL_MAX_PX}px))`,
            minWidth: `calc(7rem + ${days.length * CELL_MIN_PX}px)`,
          }}
        >
          <caption className="sr-only">Viral Meter per isu per hari, skala 0–100, isu dengan VM terakhir tertinggi di atas</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-[1] w-28 bg-surface sm:w-40">
                <span className="sr-only">Isu</span>
              </th>
              {days.map((d) => (
                <th key={d} scope="col" className="num pb-1 text-center text-xs font-medium text-fg-subtle">
                  <abbr title={fmtDate(d, "EEEE, d MMM yyyy")} className="no-underline">
                    {fmtDate(d, short ? "d MMM" : "d")}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byLatestVm(series).map((s) => (
              <HeatRow key={s.key} series={s} days={days} href={hrefFor(s.key)} />
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function HeatRow({ series: s, days, href }: { series: IssueSeries; days: string[]; href: string }) {
  const values = vmByDay(s.points, days);
  const deltas = dayDeltas(values);
  return (
    <tr>
      <th scope="row" className="sticky left-0 z-[1] bg-surface pr-2 text-left font-normal">
        <Link href={href} className="block truncate rounded-[var(--radius-sm)] py-1 text-sm font-semibold text-fg hover:underline">
          {s.label}
        </Link>
      </th>
      {values.map((vm, i) => {
        const when = fmtDate(days[i], "d MMM");
        if (vm === null) {
          return (
            <td key={days[i]} title={`${s.label} · ${when}: tidak ada data`} className={cn("h-8 rounded-[3px]", NO_DATA_CELL)}>
              <span className="sr-only">tidak ada data</span>
            </td>
          );
        }
        const d = deltas[i];
        const move = d === null || d === 0 ? "" : `, ${d > 0 ? "naik" : "turun"} ${fmtNumber(Math.abs(d), { digits: 1 })}`;
        const text = `VM ${fmtNumber(vm, { digits: 1 })}${move}`;
        const style = { background: heatFill(vm), "--ink": heatInk(vm, "light"), "--ink-dark": heatInk(vm, "dark") };
        return (
          <td
            key={days[i]}
            title={`${s.label} · ${when}: ${text}`}
            className="h-8 rounded-[3px] p-0 hover:outline-2 hover:outline-fg"
            style={style as CSSProperties}
          >
            <div aria-hidden className="@container flex h-8 items-center justify-center">
              <span className="num hidden items-baseline gap-0.5 text-xs font-medium text-(color:--ink) @min-[2.75rem]:inline-flex dark:text-(color:--ink-dark)">
                {fmtNumber(vm, { digits: 1 })}
                {d !== null && d !== 0 && <span className="text-[0.625rem] leading-none">{d > 0 ? "▲" : "▼"}</span>}
              </span>
            </div>
            <span className="sr-only">{text}</span>
          </td>
        );
      })}
    </tr>
  );
}

/** One legend: a continuous 0–100 bar with the tier boundaries as ticks, the tier names under it, and no data. */
function HeatLegend({ cfg }: { cfg: Cfg }) {
  const g = cfg.tierGoldMin;
  const r = cfg.tierRedMin;
  const ticks = [0, g, r, 100];
  const zones = [
    { label: TIER_LABEL.grey, at: g / 2 },
    { label: TIER_LABEL.gold, at: (g + r) / 2 },
    { label: TIER_LABEL.red, at: (r + 100) / 2 },
  ];
  return (
    <figcaption className="flex flex-wrap items-start gap-x-8 gap-y-3 text-xs font-semibold text-fg-muted">
      <div
        className="w-full max-w-sm"
        role="img"
        aria-label={`Skala Viral Meter 0–100: ${TIER_LABEL.grey} sampai ${g}, ${TIER_LABEL.gold} sampai ${r}, ${TIER_LABEL.red} di atas ${r}`}
      >
        <div className="relative h-2.5 rounded-[2px]" style={{ background: RAMP }}>
          {[g, r].map((t) => (
            <span key={t} className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-fg" style={{ left: `${t}%` }} />
          ))}
        </div>
        <div className="num relative mt-1 h-4 text-fg-subtle">
          {ticks.map((t) => (
            <span
              key={t}
              className={cn("absolute", t === 0 ? "left-0" : t === 100 ? "right-0" : "-translate-x-1/2")}
              style={t === 0 || t === 100 ? undefined : { left: `${t}%` }}
            >
              {fmtNumber(t)}
            </span>
          ))}
        </div>
        <div className="relative h-4">
          {zones.map((z) => (
            <span key={z.label} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${z.at}%` }}>
              {z.label}
            </span>
          ))}
        </div>
      </div>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className={cn("h-2.5 w-6 rounded-[2px]", NO_DATA_CELL)} />
        Tidak ada data
      </span>
    </figcaption>
  );
}

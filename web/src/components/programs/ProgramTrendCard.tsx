import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { fmtDate, fmtNumber, NO_DATA } from "@/lib/format";
import type { IssueSeries } from "@/lib/queries/range";
import { fillDays } from "./model";
import { VmMiniChart } from "./VmMiniChart";

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-fg-subtle">{label}</dt>
      <dd className="num mt-0.5 text-sm font-semibold text-fg">{children}</dd>
    </div>
  );
}

/**
 * Range mode, one program: its linked issue's Viral Meter across the range's days (small multiple) and the period
 * figures behind it. Only days with a snapshot are plotted or counted.
 */
export function ProgramTrendCard({
  name,
  href,
  series,
  days,
  gold,
  red,
}: {
  name: string;
  href: string;
  series: IssueSeries | null;
  days: string[];
  gold: number;
  red: number;
}) {
  return (
    <article className="flex h-full flex-col gap-3 rounded-[var(--radius-md)] border border-line bg-surface p-4 shadow-1 md:p-5">
      <header className="min-w-0">
        <h3 className="font-bold text-balance text-fg">
          <Link href={href} className="group inline-flex items-start gap-1 hover:underline hover:underline-offset-4">
            {name}
            <ArrowUpRight aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
          </Link>
        </h3>
        {series && <p className="text-sm text-fg-subtle">VM isu {series.label}</p>}
      </header>
      {series ? (
        <>
          <VmMiniChart
            points={fillDays(days, series.points)}
            gold={gold}
            red={red}
            label={`Viral Meter ${name}: ${series.points.length} hari berdata, rata-rata ${fmtNumber(series.avgVm, { digits: 1 })}.`}
          />
          <dl className="mt-auto grid grid-cols-3 gap-3 border-t border-line pt-3">
            <Stat label="Rata-rata">{fmtNumber(series.avgVm, { digits: 1 })}</Stat>
            <Stat label="Puncak">
              {series.peak ? (
                <>
                  {fmtNumber(series.peak.vm, { digits: 1 })}{" "}
                  <span className="font-normal text-fg-subtle">{fmtDate(series.peak.date, "d MMM")}</span>
                </>
              ) : (
                "—"
              )}
            </Stat>
            <Stat label="Hari Tinggi">
              {fmtNumber(series.daysTinggi)}
              <span className="font-normal text-fg-subtle"> / {fmtNumber(series.points.length)}</span>
            </Stat>
          </dl>
        </>
      ) : (
        <p className="text-sm text-fg-subtle">{NO_DATA}: belum ada snapshot isu terkait dalam rentang ini.</p>
      )}
    </article>
  );
}

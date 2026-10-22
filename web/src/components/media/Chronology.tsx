import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { withParams, type SearchRecord } from "@/components/people/url";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import { heatBin, type ChronologyRow } from "./model";

/** Sequential blue ramp, one step per bin; the two darkest-ink steps flip the numeral to canvas ink for AA. */
const BIN = [
  "bg-[var(--seq-1)] text-fg-muted",
  "bg-[var(--seq-2)] text-fg",
  "bg-[var(--seq-3)] text-fg",
  "bg-[var(--seq-5)] text-bg font-bold",
  "bg-[var(--seq-6)] text-bg font-bold",
];

/**
 * Topic chronology (old COMINT "Kronologi topik berita · frekuensi per hari"): pipeline articles per issue per
 * news day as a heat table, with the total and the busiest day. Days the pipeline has no article at all show "—".
 */
export function Chronology({
  days,
  rows,
  keep,
  partialDay,
}: {
  days: string[];
  rows: ChronologyRow[];
  keep: SearchRecord;
  /** The running news day (its counts are still growing). */
  partialDay?: string | null;
}) {
  if (rows.length === 0) return <EmptyState description="Belum ada berita pipeline yang cocok dengan isu terpantau." />;
  const max = Math.max(...rows.flatMap((r) => r.cells.map((v) => v ?? 0)));
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-[3px] text-sm">
        <caption className="sr-only">Jumlah artikel per isu per hari berita</caption>
        <thead>
          <tr className="label-caps">
            <th scope="col" className="pb-1 text-left font-extrabold">
              Isu
            </th>
            {days.map((d) => (
              <th key={d} scope="col" className="num pb-1 text-center font-medium">
                {fmtDate(d, "d MMM")}
                {d === partialDay && <span className="sr-only"> (hari berjalan)</span>}
                {d === partialDay && <span aria-hidden>*</span>}
              </th>
            ))}
            <th scope="col" className="pb-1 text-right font-extrabold">
              Total
            </th>
            <th scope="col" className="pb-1 text-right font-extrabold">
              Puncak
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className="max-w-[14rem] pr-2 text-left font-semibold">
                <Link
                  href={withParams(`/isu/${encodeURIComponent(r.key)}`, keep)}
                  className="block truncate text-fg hover:underline"
                >
                  {r.label}
                </Link>
              </th>
              {r.cells.map((v, i) => (
                <td
                  key={days[i]}
                  title={
                    v === null
                      ? "Pipeline belum berjalan pada hari ini"
                      : `${r.label}, ${fmtDate(days[i], "d MMM")}: ${fmtNumber(v)} artikel`
                  }
                  className={cn(
                    "num h-8 rounded-[var(--radius-sm)] px-2 text-center",
                    v === null ? "border border-dashed border-line text-fg-subtle" : BIN[heatBin(v, max)],
                  )}
                >
                  {v === null ? "—" : fmtNumber(v)}
                </td>
              ))}
              <td className="num pl-2 text-right font-bold text-fg">{fmtNumber(r.total)}</td>
              <td className="num pl-2 text-right text-fg-muted">{r.peak ? fmtDate(r.peak, "d MMM") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

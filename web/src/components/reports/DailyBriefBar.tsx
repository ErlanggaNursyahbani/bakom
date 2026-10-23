import { Download } from "lucide-react";
import { Button, buttonClass } from "@/components/ui";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { DAILY_LABEL, dailyHref, fmtSize, type DailyItem, type DailyKind } from "@/lib/reports/daily";

const SUMMARIES = ["media", "mbg"] as const satisfies readonly DailyKind[];

/**
 * Overview: "Unduh Daily Brief" for the edition date chosen in the header, plus small links to that date's two
 * Media Summaries. Disabled with the reason when that date has no published report.
 */
export function DailyBriefBar({ date, reports }: { date: string; reports: Partial<Record<DailyKind, DailyItem>> }) {
  const daily = reports.daily;
  return (
    <section
      aria-label="Unduh laporan harian"
      className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-panel p-4 shadow-1 md:flex-row md:items-center md:justify-between md:px-6"
    >
      <div className="min-w-0">
        <p className="font-display text-md font-black text-fg">Daily Brief {fmtDate(date)}</p>
        <p id="daily-brief-note" className={daily ? "meta mt-1" : "mt-1 text-sm text-fg-muted"}>
          {daily
            ? `PDF · ${fmtSize(daily.sizeBytes)} · terbit ${fmtDateTime(daily.publishedAt)}`
            : "Belum ada PDF terbit untuk tanggal ini. Pilih tanggal lain di bilah atas."}
        </p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
        {daily ? (
          <a
            href={dailyHref("daily", date)}
            download={daily.filename}
            className={buttonClass("primary", "md", "h-12 px-6 text-md")}
          >
            <Download aria-hidden />
            Unduh Daily Brief
          </a>
        ) : (
          <Button disabled aria-describedby="daily-brief-note" icon={<Download aria-hidden />} className="h-12 px-6 text-md">
            Unduh Daily Brief
          </Button>
        )}
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label={`Media Summary ${fmtDate(date)}`}>
          {SUMMARIES.map((kind) => {
            const r = reports[kind];
            return (
              <li key={kind}>
                {r ? (
                  <a
                    href={dailyHref(kind, date)}
                    download={r.filename}
                    title={`${DAILY_LABEL[kind]} ${fmtDate(date)} · ${fmtSize(r.sizeBytes)}`}
                    className="inline-flex min-h-10 items-center gap-1.5 font-bold text-accent-fg underline-offset-4 hover:underline"
                  >
                    <Download aria-hidden className="size-4" />
                    {DAILY_LABEL[kind]}
                  </a>
                ) : (
                  <span className="inline-flex items-center text-fg-subtle sm:min-h-10">{DAILY_LABEL[kind]} · belum terbit</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

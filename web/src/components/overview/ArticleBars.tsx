import { fmtDate, fmtNumber } from "@/lib/format";

/** Above this many days only the peak and the last bar carry a value label (the rest are in the tooltip). */
const LABEL_ALL_MAX = 14;

/**
 * Pipeline articles per news day (07.00 → 07.00 WIB). One series, bars labelled directly; a day with no
 * articles in the data is a dashed stub, not a zero bar. Server-rendered HTML.
 */
export function ArticleBars({
  perDay,
  days,
  partialDay = null,
}: {
  perDay: { date: string; articles: number }[];
  days: string[];
  /** The still-running last news day: drawn lighter, like VolumeBars on /media. */
  partialDay?: string | null;
}) {
  const by = new Map(perDay.map((p) => [p.date, p.articles]));
  const max = Math.max(1, ...perDay.map((p) => p.articles));
  const peak = perDay.find((p) => p.articles === max)?.date;
  const last = perDay.at(-1)?.date;
  return (
    // rtl scroller: a long range opens on its newest days; the bars and labels stay ltr.
    <div className="overflow-x-auto [direction:rtl] *:[direction:ltr]">
      <ol
        aria-label="Jumlah berita per hari"
        className="flex h-44 items-end gap-0.5 border-b border-line px-3"
        style={{ minWidth: `${days.length * 1.5}rem` }}
      >
        {days.map((d) => {
          const n = by.get(d);
          const label = days.length <= LABEL_ALL_MAX || d === peak || d === last;
          const text = n === undefined ? "tidak ada data" : `${fmtNumber(n)} berita${d === partialDay ? " (hari berjalan)" : ""}`;
          return (
            <li key={d} title={`${fmtDate(d, "d MMM")}: ${text}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              <span className="sr-only">
                {fmtDate(d, "d MMM")}: {text}
              </span>
              {n === undefined ? (
                <span aria-hidden className="h-2 w-full rounded-t-[4px] border border-b-0 border-dashed border-line-strong" />
              ) : (
                <>
                  {label && (
                    <span aria-hidden className="num mb-1 text-xs whitespace-nowrap text-fg-muted">
                      {fmtNumber(n)}
                    </span>
                  )}
                  <span
                    aria-hidden
                    className="w-full max-w-10 rounded-t-[4px]"
                    style={{ height: `${Math.max(2, (n / max) * 80)}%`, background: "var(--chart-1)", opacity: d === partialDay ? 0.45 : 1 }}
                  />
                </>
              )}
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="mt-1.5 flex gap-0.5 px-3" style={{ minWidth: `${days.length * 1.5}rem` }}>
        {days.map((d) => (
          <span key={d} className="num min-w-0 flex-1 text-center text-xs text-fg-subtle">
            {fmtDate(d, "d")}
          </span>
        ))}
      </div>
    </div>
  );
}

import Link from "next/link";
import { Avatar } from "@/components/ui";
import { fmtDate, fmtNumber } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import type { OfficialMention } from "@/lib/queries/live";
import { editionHref } from "./url";

/**
 * Live layer of /tokoh: officials named most often in the selected edition's pipeline articles.
 * Counts only (articles that name them); no sentiment and no quotes: those come from the curated register.
 */
export function MentionsPanel({
  rows,
  scanned,
  win,
  date,
  className,
}: {
  rows: OfficialMention[];
  scanned: number;
  win: LiveWindow;
  date: string;
  className?: string;
}) {
  const top = Math.max(1, ...rows.map((r) => r.mentions));
  // An older edition's window ends at exactly 07.00 WIB on its date (lib/live.liveWindow); the latest one ends "now".
  const isLive = win.to.getTime() !== new Date(`${date}T07:00:00+07:00`).getTime();
  return (
    <section aria-labelledby="disebut-h" className={className}>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="disebut-h" className="text-md font-bold text-fg">
            {isLive ? "Paling disebut hari ini" : `Paling disebut · ${fmtDate(date)}`}
          </h2>
          <p className="mt-1 text-sm text-fg-muted">Pejabat yang namanya muncul di judul atau ringkasan berita, menurut jumlah artikel.</p>
        </div>
        <p className="meta">
          Pipeline · {fmtWindow(win)} · {fmtNumber(scanned)} artikel
        </p>
      </header>
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">Belum ada berita pipeline pada jendela edisi ini.</p>
      ) : (
        <ol aria-label="Pejabat paling disebut" className="grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.slug}>
              <Link
                href={editionHref(`/tokoh/${encodeURIComponent(r.slug)}`, date)}
                className="relative flex min-h-14 items-center gap-3 overflow-hidden rounded-[var(--radius-sm)] px-2.5 py-2 transition-colors duration-[var(--dur-fast)] hover:bg-sunken active:bg-line/60"
              >
                <span
                  aria-hidden
                  className="absolute inset-y-1 left-0 rounded-[var(--radius-sm)] bg-[var(--chart-1)] opacity-[0.08] dark:opacity-20"
                  style={{ width: `${(r.mentions / top) * 100}%` }}
                />
                <Avatar name={r.name} images={r} className="relative" />
                <span className="relative min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fg">{r.name}</span>
                  <span className="block truncate text-sm text-fg-subtle">
                    {[r.position, r.institutionAbbr].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="relative shrink-0 text-right">
                  <span className="num block text-md font-semibold text-fg">{fmtNumber(r.mentions)}</span>
                  <span className="block text-xs text-fg-subtle">artikel</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

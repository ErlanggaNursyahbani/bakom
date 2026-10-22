import Link from "next/link";
import { Avatar, SectionPanel } from "@/components/ui";
import { fmtDate, fmtNumber } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import type { OfficialMention } from "@/lib/queries/live";
import type { DateSpan } from "@/lib/queries/range";
import { fmtSpan } from "@/lib/range";
import { withParams, type SearchRecord } from "./url";

/**
 * Live layer of /kl: officials named most often in the selected edition's (or range's) pipeline articles.
 * Counts only (articles that name them); no sentiment and no quotes: those come from the curated register.
 * `span` = range mode (the window covers the whole range); `keep` = the date params the profile links carry.
 */
export function MentionsPanel({
  rows,
  scanned,
  win,
  date,
  span,
  keep,
  className,
}: {
  rows: OfficialMention[];
  scanned: number;
  win: LiveWindow;
  date: string;
  span?: DateSpan;
  keep: SearchRecord;
  className?: string;
}) {
  const top = Math.max(1, ...rows.map((r) => r.mentions));
  // An older edition's window ends at exactly 07.00 WIB on its date (lib/live.liveWindow); the latest one ends "now".
  const isLive = win.to.getTime() !== new Date(`${date}T07:00:00+07:00`).getTime();
  const title = span
    ? `Paling disebut · ${fmtSpan(span.from, span.to)}`
    : isLive
      ? "Paling disebut hari ini"
      : `Paling disebut · ${fmtDate(date)}`;
  return (
    <SectionPanel
      title={title}
      description="Pejabat yang namanya muncul di judul atau ringkasan berita, menurut jumlah artikel."
      meta={`Pipeline · ${fmtWindow(win)} · ${fmtNumber(scanned)} artikel`}
      className={className}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">
          {span ? "Belum ada berita pipeline dalam rentang ini." : "Belum ada berita pipeline pada jendela edisi ini."}
        </p>
      ) : (
        <ol aria-label="Pejabat paling disebut" className="grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2 lg:grid-cols-1">
          {rows.map((r) => (
            <li key={r.slug}>
              <Link
                href={withParams(`/kl/${encodeURIComponent(r.slug)}`, keep)}
                className="relative flex min-h-14 items-center gap-3 overflow-hidden rounded-[var(--radius-sm)] px-2.5 py-2 transition-colors duration-[var(--dur-fast)] hover:bg-accent-soft active:bg-line/60"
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
    </SectionPanel>
  );
}

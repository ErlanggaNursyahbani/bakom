import { ChevronDown } from "lucide-react";
import { AlignmentChip, EmptyState } from "@/components/ui";
import { fmtDate, fmtDateLong, fmtNumber } from "@/lib/format";
import { NetValue, ProvenanceNote, SourceLinks } from "./bits";
import { FoldAllButton } from "./FoldAllButton";
import { ALIGNMENT_LABEL, ALIGNMENTS, countAlignments, statementClusterLabel, statementLinks, type AlignmentCounts, type StatementRow } from "./model";
import { StatementFlags } from "./RegisterPanel";
import { groupByDay } from "./timeline";

const TIMELINE_ID = "linimasa-pernyataan";

/** Sejalan, perlu diselaraskan and menekan always; netral only when there is one. */
const shown = (c: AlignmentCounts) => ALIGNMENTS.filter((a) => a !== "netral" || c.netral > 0);

/**
 * One official's statements, newest day first. Each day is a fold (native details/summary) whose summary row
 * keeps the day's alignment counts visible; the newest day starts open. Dots (not rails) mark alignment.
 * The header KPIs already carry the total, so the line above the folds only breaks it down.
 */
export function StatementTimeline({ statements }: { statements: StatementRow[] }) {
  if (statements.length === 0) return <EmptyState description="Belum ada pernyataan terpetakan untuk tokoh ini di edisi ini." />;
  const days = groupByDay(statements);
  const all = countAlignments(statements);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm text-fg-muted">
          {shown(all)
            .map((a) => `${fmtNumber(all[a])} ${ALIGNMENT_LABEL[a].toLowerCase()}`)
            .join(" · ")}
        </p>
        {days.length > 1 && <FoldAllButton target={TIMELINE_ID} />}
      </div>
      <ol id={TIMELINE_ID} className="space-y-3">
        {days.map(({ date, items, counts, fresh }, i) => (
          <li key={date ?? "tanpa-tanggal"}>
            <details data-day open={i === 0} className="group rounded-[var(--radius-md)] border border-line bg-surface shadow-1">
              <summary className="flex list-none flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-md)] px-4 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-sunken group-open:rounded-b-none [&::-webkit-details-marker]:hidden">
                <h3 className="num min-w-24 text-sm font-bold text-fg">
                  <time dateTime={date ?? undefined} title={fmtDateLong(date)}>
                    {date ? fmtDate(date) : "Tanpa tanggal"}
                  </time>
                </h3>
                <span className="flex flex-wrap items-center gap-1.5">
                  {shown(counts).map((a) => (
                    <AlignmentChip key={a} alignment={a} count={counts[a]} />
                  ))}
                  {fresh > 0 && (
                    <span className="text-sm text-fg-muted">
                      · <span className="num">{fmtNumber(fresh)}</span> baru
                    </span>
                  )}
                </span>
                <ChevronDown
                  aria-hidden
                  className="ml-auto size-4 shrink-0 text-fg-subtle transition-transform duration-[var(--dur-fast)] group-open:rotate-180"
                />
              </summary>
              <ul className="space-y-3 rounded-b-[var(--radius-md)] border-t border-line bg-bg p-3 md:p-4">
                {items.map((s) => (
                  <li key={s.id} className="rounded-[var(--radius-md)] border border-line bg-surface p-4 shadow-1">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <AlignmentChip alignment={s.alignment} />
                      <StatementFlags s={s} />
                      <span className="text-xs text-fg-subtle">
                        No. <span className="num">{s.no}</span> · {statementClusterLabel(s.cluster)}
                      </span>
                    </div>
                    <p className="text-base text-fg">{s.summary}</p>
                    {s.responseNet !== null && (
                      <p className="mt-2 flex items-center gap-2 text-sm text-fg-muted">
                        Respons publik <NetValue value={s.responseNet} className="justify-start" />
                      </p>
                    )}
                    <details className="group mt-3">
                      <summary className="cursor-pointer text-sm font-semibold text-fg-muted hover:text-fg">Sumber & media</summary>
                      <div className="mt-3 space-y-2">
                        {s.outlets.length > 0 && <p className="text-sm text-fg-muted">Diberitakan: {s.outlets.join(", ")}</p>}
                        <SourceLinks urls={statementLinks(s)} />
                        <ProvenanceNote provenance={s.provenance} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ol>
    </>
  );
}

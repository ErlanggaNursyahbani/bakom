import { AlignmentChip, EmptyState } from "@/components/ui";
import { fmtDate, fmtDateLong } from "@/lib/format";
import { NetValue, ProvenanceNote, SourceLinks } from "./bits";
import { statementClusterLabel, statementLinks, type StatementRow } from "./model";
import { StatementFlags } from "./RegisterPanel";

function byDate(rows: StatementRow[]): [string | null, StatementRow[]][] {
  const out = new Map<string | null, StatementRow[]>();
  for (const s of rows) out.set(s.date, [...(out.get(s.date) ?? []), s]);
  return [...out];
}

/** Vertical timeline of one official's statements, newest day first. Dots (not rails) mark alignment. */
export function StatementTimeline({ statements }: { statements: StatementRow[] }) {
  if (statements.length === 0) return <EmptyState description="Belum ada pernyataan terpetakan untuk tokoh ini di edisi ini." />;
  return (
    <ol className="space-y-8">
      {byDate(statements).map(([day, list]) => (
        <li key={day ?? "tanpa-tanggal"} className="grid gap-3 md:grid-cols-[9rem_1fr] md:gap-6">
          <h3 className="num text-sm font-bold text-fg-muted md:pt-4">
            <time dateTime={day ?? undefined} title={fmtDateLong(day)}>
              {day ? fmtDate(day) : "Tanpa tanggal"}
            </time>
          </h3>
          <ul className="space-y-3">
            {list.map((s) => (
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
        </li>
      ))}
    </ol>
  );
}

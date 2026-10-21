import { ChevronRight } from "lucide-react";
import { Chip, EmptyState, type ChipTone } from "@/components/ui";
import { groupRecommendations, type RecommendationRow } from "./model";

const PRIORITY_TONE: Record<RecommendationRow["priority"], ChipTone> = {
  P1: "brand",
  P2: "gold",
  P3: "neutral",
};

function Meta({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs font-semibold text-fg-subtle">{label}</dt>
      <dd className="text-sm text-fg">{value}</dd>
    </div>
  );
}

/** Recommendations for the program's issue, grouped per source product, P1 first. */
export function Recommendations({ rows }: { rows: RecommendationRow[] }) {
  if (rows.length === 0) return <EmptyState description="Belum ada rekomendasi untuk program ini di edisi ini." />;
  return (
    <div className="space-y-8">
      {groupRecommendations(rows).map((g, i) => (
        <details key={g.product ?? "_"} open={i === 0} className="group">
          <summary className="mb-3 flex cursor-pointer list-none items-center gap-2 rounded-[var(--radius-sm)] py-1 hover:text-fg">
            <ChevronRight
              aria-hidden
              className="size-4 text-fg-subtle transition-transform duration-[var(--dur-fast)] group-open:rotate-90"
            />
            <h3 className="text-sm font-bold text-fg">{g.label}</h3>
            <span className="num rounded-full bg-sunken px-1.5 text-xs leading-5 text-fg-muted">{g.items.length}</span>
          </summary>
          <ol className="space-y-3">
            {g.items.map((r) => (
              <li key={r.id} className="rounded-[var(--radius-md)] border border-line bg-surface p-4 shadow-1">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Chip tone={PRIORITY_TONE[r.priority]}>{r.priority}</Chip>
                  {r.priorityLabel && (
                    <span className="text-xs font-semibold text-fg-subtle">Prioritas {r.priorityLabel.toLowerCase()}</span>
                  )}
                  {r.timing && <span className="text-xs text-fg-subtle">· {r.timing}</span>}
                </div>
                <p className="text-base text-fg">{r.action}</p>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Meta label="Pelaksana" value={r.actors.length ? r.actors.join(", ") : null} />
                  <Meta label="Tujuan" value={r.goal} />
                  <Meta label="Kanal" value={r.channel} />
                  <Meta label="Indikator" value={r.kpi} />
                  <Meta label="Risiko" value={r.risk} />
                </dl>
              </li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}

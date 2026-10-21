import { EmptyState } from "@/components/ui";
import { fmtNumber } from "@/lib/format";
import { NetValue, ProvenanceNote } from "./bits";
import { scopeLabel, type SentimentRow } from "./model";

/**
 * Net sentiment per scope, news and comments as two separate measures (never blended).
 * Notes carry the analyst's context from the edition (e.g. "tanpa komentar baru 19–20 Okt").
 */
export function SentimentByScope({ rows }: { rows: SentimentRow[] }) {
  if (rows.length === 0) return <EmptyState description="Sentimen bersih belum diukur untuk edisi ini." />;
  return (
    <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface">
      {rows.map((r) => (
        // Scope label above its values: the panel is a narrow side column on desktop, so a
        // label column beside the numbers would leave them ~80px.
        <li key={r.scope} className="space-y-3 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-bold text-fg">{scopeLabel(r.scope)}</p>
            {r.n !== null && <p className="num text-xs text-fg-subtle">n = {fmtNumber(r.n)}</p>}
          </div>
          <div className="min-w-0 space-y-2">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="min-w-0">
                <dt className="text-xs font-semibold text-fg-subtle">Berita</dt>
                <dd className="mt-1">
                  <NetValue value={r.netNews} className="justify-start" />
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-semibold text-fg-subtle">Komentar publik</dt>
                <dd className="mt-1">
                  <NetValue value={r.netComments} className="justify-start" />
                  {r.netCommentsLikeWeighted !== null && (
                    <span className="mt-0.5 block text-xs text-fg-subtle">
                      berbobot suka <span className="num">{fmtNumber(r.netCommentsLikeWeighted)}</span>
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            {r.note && <p className="text-sm text-fg-muted">{r.note}</p>}
            <ProvenanceNote provenance={r.provenance} />
          </div>
        </li>
      ))}
    </ul>
  );
}

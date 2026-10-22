import { withParams, type SearchRecord } from "@/components/people/url";
import { ButtonLink } from "@/components/ui";
import { NetValue, ProvenanceNote } from "@/components/people/bits";
import { fmtPercent } from "@/lib/format";
import { KeyArticles } from "./KeyArticles";
import type { ArticleRow, ClusterRow } from "./model";

/** Cluster drawer body: share + score -> positive vs critical narrative (tinted panels) -> key articles -> provenance. */
export function ClusterDetail({ cluster, articles, keep }: { cluster: ClusterRow; articles: ArticleRow[]; keep: SearchRecord }) {
  return (
    <div className="space-y-8">
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="text-sm font-semibold text-fg-subtle">Porsi pemberitaan</dt>
          <dd className="num mt-1 text-xl font-extrabold text-fg">{fmtPercent(cluster.sharePct)}</dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-fg-subtle">Score Narasi</dt>
          <dd className="mt-1 text-xl font-extrabold">
            <NetValue value={cluster.score} className="justify-start" />
          </dd>
        </div>
      </dl>

      <div className="grid gap-3">
        <section aria-labelledby="cl-pos" className="rounded-[var(--radius-md)] bg-positive-soft p-4">
          <h3 id="cl-pos" className="mb-1 text-sm font-bold text-positive-fg">
            Narasi positif
          </h3>
          <p className="text-sm text-fg">{cluster.positiveNarrative ?? "Belum ada data."}</p>
        </section>
        <section aria-labelledby="cl-neg" className="rounded-[var(--radius-md)] bg-negative-soft p-4">
          <h3 id="cl-neg" className="mb-1 text-sm font-bold text-negative-fg">
            Narasi kritis
          </h3>
          <p className="text-sm text-fg">{cluster.criticalNarrative ?? "Belum ada data."}</p>
        </section>
      </div>

      <section aria-labelledby="cl-art" className="space-y-3">
        <h3 id="cl-art" className="text-sm font-bold text-fg">
          Artikel kunci klaster ini
        </h3>
        <KeyArticles articles={articles} empty="Belum ada artikel kunci yang ditandai untuk klaster ini." />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ProvenanceNote provenance={cluster.provenance} />
        {cluster.issueKey && (
          <ButtonLink href={withParams(`/isu/${encodeURIComponent(cluster.issueKey)}`, keep)} variant="secondary" size="sm">
            Buka isu terkait
          </ButtonLink>
        )}
      </div>
    </div>
  );
}

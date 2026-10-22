import { Card, EmptyState, Tabs } from "@/components/ui";
import { withParams, type SearchRecord } from "@/components/people/url";
import { fmtPercent } from "@/lib/format";
import { DivergingAxis, DivergingBars } from "./DivergingBars";
import { KeyArticles } from "./KeyArticles";
import { isArticleSentiment, mediaScopeName, rankClusters, type ArticleRow, type ClusterRow, type OutletRow } from "./model";
import { OutletsSection } from "./OutletsSection";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Curated Score Narasi per cluster (client PDFs); a bar opens the cluster drawer (?klaster=). */
export function ClusterCard({ clusters, scope, sp }: { clusters: ClusterRow[]; scope: string; sp: SearchRecord }) {
  const ranked = rankClusters(clusters);
  return (
    <Card title="Score Narasi per klaster" description={clusters[0]?.window ?? mediaScopeName(scope)}>
      {/* No legend: the axis under the bars already names both directions. */}
      {ranked.length ? (
        <>
          <DivergingBars
            label="Score Narasi per klaster, klik untuk detail"
            items={ranked.map((c) => ({
              key: c.key,
              label: c.name,
              sublabel: c.sharePct === null ? undefined : `${fmtPercent(c.sharePct)} pemberitaan`,
              value: c.score,
              href: withParams("/media", sp, { klaster: c.key }),
            }))}
          />
          <DivergingAxis />
        </>
      ) : (
        <EmptyState description="Klaster narasi belum ada data." />
      )}
    </Card>
  );
}

/** Curated evidence: outlets table (?lihat=media) or key articles filtered by sentiment (?lihat=artikel&sent=). */
export function MediaEvidence({ outlets, articles, sp }: { outlets: OutletRow[]; articles: ArticleRow[]; sp: SearchRecord }) {
  const view = one(sp.lihat) === "artikel" ? "artikel" : "media";
  const sentParam = one(sp.sent);
  const sent = isArticleSentiment(sentParam) ? sentParam : null;
  return (
    <>
      <Tabs
        param="lihat"
        label="Bukti media"
        className="mb-6"
        tabs={[
          { value: "media", label: "Media" },
          { value: "artikel", label: "Artikel kunci" },
        ]}
      />
      {view === "media" ? (
        <OutletsSection outlets={outlets} sort={one(sp.urut) ?? null} />
      ) : (
        <div className="space-y-4">
          <Tabs
            variant="segmented"
            label="Sentimen artikel"
            param="sent"
            defaultValue="semua"
            tabs={[
              { value: "semua", label: "Semua" },
              { value: "positif", label: "Positif" },
              { value: "netral", label: "Netral" },
              { value: "negatif", label: "Negatif" },
            ]}
          />
          <KeyArticles articles={sent ? articles.filter((a) => a.sentiment === sent) : articles} />
        </div>
      )}
    </>
  );
}

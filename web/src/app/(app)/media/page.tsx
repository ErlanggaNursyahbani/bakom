import { notFound } from "next/navigation";
import { Card, Drawer, EmptyState, KPI, KPIRow, PageHeader, Reveal, SectionLegend, Tabs, type LegendItem } from "@/components/ui";
import { ClusterDetail } from "@/components/media/ClusterDetail";
import { DivergingAxis, DivergingBars } from "@/components/media/DivergingBars";
import { KeyArticles } from "@/components/media/KeyArticles";
import { OutletsSection } from "@/components/media/OutletsSection";
import { TrendChart } from "@/components/media/TrendChart";
import {
  articleScope,
  buildTrend,
  isArticleSentiment,
  lastNDays,
  latestWithDelta,
  mediaScopeName,
  mediaScopeTab,
  mediaTakeaway,
  rankClusters,
  seriesKeysFor,
} from "@/components/media/model";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { withParams } from "@/components/people/url";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { resolveEditionDate } from "@/lib/edition";
import { fmtDate, fmtPercent } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { getSeriesWindow, latestMediaEdition, listClusters, listKeyArticles, listMediaScopes, listOutlets } from "@/lib/queries/media";

const QUESTION = "Media mana yang membentuk narasi?";
const TREND_DAYS = 7;

export default async function MediaPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const date = await resolveEditionDate(sp.d);
  const scopes = date ? await listMediaScopes(date) : [];
  if (!date || scopes.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Media & Bukti" />
        <EditionEmpty what="Ringkasan media" date={date} latest={await latestMediaEdition()} path="/media" />
      </>
    );
  }

  const wanted = first(sp.cakupan);
  const scope = wanted && scopes.includes(wanted) ? wanted : scopes[0];
  const keys = seriesKeysFor(scope);
  const [clusters, outlets, allArticles, series] = await Promise.all([
    listClusters(date, scope),
    listOutlets(date, scope),
    listKeyArticles(date),
    getSeriesWindow([keys.score, keys.volume], date, TREND_DAYS),
  ]);

  const scorePoints = series.points.get(keys.score) ?? [];
  const latest = latestWithDelta(scorePoints);
  const trend = buildTrend(lastNDays(date, TREND_DAYS), scorePoints, series.points.get(keys.volume) ?? []);
  const hasVolume = trend.some((p) => p.volume !== null);
  const hasScore = trend.some((p) => p.score !== null);
  const articles = allArticles.filter((a) => articleScope(a, scopes) === scope);
  const ranked = rankClusters(clusters);
  const view = first(sp.lihat) === "artikel" ? "artikel" : "media";
  const sentParam = first(sp.sent);
  const sent = isArticleSentiment(sentParam) ? sentParam : null;

  const klasterKey = first(sp.klaster);
  const cluster = klasterKey ? clusters.find((c) => c.key === klasterKey) : undefined;
  if (klasterKey && !cluster) notFound();
  if (cluster) await auditView(user.id, "/media", { d: date, cluster: cluster.key });

  const trendLegend: LegendItem[] = [
    ...(hasVolume
      ? [
          {
            label: series.labels.get(keys.volume)?.label ?? "Volume harian",
            color: "var(--chart-2)",
          },
        ]
      : []),
    {
      label: "Score Narasi harian",
      color: "var(--chart-1)",
      shape: "line" as const,
    },
    {
      label: "Nol (berimbang)",
      color: "var(--line-strong)",
      shape: "dash" as const,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={QUESTION}
        meta={`Edisi ${fmtDate(date)} · ${mediaScopeName(scope)}`}
        title={mediaTakeaway(scope, latest?.value ?? null, clusters)}
      />

      {scopes.length > 1 && (
        <Tabs param="cakupan" label="Cakupan media" className="mb-6" tabs={scopes.map((s) => ({ value: s, label: mediaScopeTab(s) }))} />
      )}

      <KPIRow className="mb-8">
        <KPI
          label="Score Narasi"
          value={latest?.value ?? null}
          digits={0}
          delta={latest?.delta}
          hint={latest ? `per ${fmtDate(latest.day, "d MMM")}, vs hari sebelumnya` : "Belum ada data"}
        />
        <KPI
          label="Klaster bernada negatif"
          value={clusters.length ? clusters.filter((c) => c.score !== null && c.score < 0).length : null}
          hint={clusters.length ? `dari ${clusters.length} klaster` : undefined}
        />
        <KPI
          label="Media bernada negatif"
          value={outlets.length ? outlets.filter((o) => o.score !== null && o.score < 0).length : null}
          hint={outlets.length ? `dari ${outlets.length} media terpantau` : undefined}
          href={withParams("/media", sp, { lihat: null, urut: "score:asc" })}
        />
        <KPI
          label="Artikel kunci negatif"
          value={articles.length ? articles.filter((a) => a.sentiment === "negatif").length : null}
          hint={articles.length ? `dari ${articles.length} artikel kunci` : undefined}
          href={withParams("/media", sp, { lihat: "artikel", sent: "negatif" })}
        />
      </KPIRow>

      <Reveal className="mb-10 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card
          title="Score Narasi per klaster"
          description={clusters[0]?.window ?? mediaScopeName(scope)}
          actions={
            <SectionLegend
              items={[
                { label: "Lebih positif", color: "var(--positive)" },
                { label: "Lebih negatif", color: "var(--negative)" },
              ]}
            />
          }
        >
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

        <Card title="Tren 7 hari" description={series.labels.get(keys.score)?.label ?? mediaScopeName(scope)} className="min-w-0">
          {hasScore || hasVolume ? (
            <>
              <SectionLegend items={trendLegend} className="mb-3" />
              <TrendChart
                points={trend}
                volumeUnit={series.labels.get(keys.volume)?.unit ?? undefined}
                summary={`Score Narasi harian ${mediaScopeName(scope)}, ${TREND_DAYS} hari sampai ${fmtDate(date)}.`}
              />
              {!hasVolume && <p className="mt-3 text-xs text-fg-subtle">Volume harian belum ada data untuk cakupan ini.</p>}
            </>
          ) : (
            <EmptyState description="Seri harian belum ada data." />
          )}
        </Card>
      </Reveal>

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
        <OutletsSection outlets={outlets} sort={first(sp.urut) ?? null} />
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

      {cluster && (
        <Drawer
          closeHref={withParams("/media", sp, { klaster: null })}
          eyebrow={`Klaster · ${cluster.window ?? mediaScopeName(scope)}`}
          title={cluster.name}
          size="lg"
        >
          <ClusterDetail cluster={cluster} articles={articles.filter((a) => a.clusterKey === cluster.key)} date={date} />
        </Drawer>
      )}
    </>
  );
}

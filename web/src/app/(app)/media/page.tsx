import { notFound } from "next/navigation";
import { Card, Drawer, EmptyState, FallbackNote, KPI, KPIRow, PageHeader, Reveal, SectionLegend, Tabs, type LegendItem } from "@/components/ui";
import { ClusterDetail } from "@/components/media/ClusterDetail";
import { DivergingAxis, DivergingBars } from "@/components/media/DivergingBars";
import { KeyArticles } from "@/components/media/KeyArticles";
import { LiveSection } from "@/components/media/LiveSection";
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
import { latestEditionWith } from "@/lib/queries/editions";
import { getLiveWindow, getOutletVolume, listLiveByIssue } from "@/lib/queries/live";
import { getSeriesWindow, latestMediaEdition, listClusters, listKeyArticles, listMediaScopes, listOutlets } from "@/lib/queries/media";

const QUESTION = "Media mana yang membentuk narasi?";
const TREND_DAYS = 7;
const LIVE_OUTLETS = 12;
const LIVE_PER_ISSUE = 3;
const LIVE_ISSUES = 6;

export default async function MediaPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const date = await resolveEditionDate(sp.d);
  if (!date) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Media & Bukti" />
        <EditionEmpty what="Ringkasan media" date={date} latest={null} path="/media" />
      </>
    );
  }
  // Curated sections fall back to the latest edition that has them; the live layer follows the selected edition.
  const [clusterDate, outletDate, win] = await Promise.all([
    latestEditionWith("clusters", date),
    latestEditionWith("outlet_stats", date),
    getLiveWindow(date),
  ]);
  const [scopes, volume, liveGroups] = await Promise.all([
    listMediaScopes(clusterDate, outletDate),
    getOutletVolume(win, LIVE_OUTLETS),
    listLiveByIssue(win, LIVE_PER_ISSUE),
  ]);
  const live = (
    <LiveSection volume={volume} groups={liveGroups.slice(0, LIVE_ISSUES)} win={win} date={date} className="mb-10" />
  );
  if (scopes.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Media & Bukti" meta={`Edisi ${fmtDate(date)}`} />
        {live}
        <EditionEmpty what="Ringkasan media" date={date} latest={await latestMediaEdition()} path="/media" />
      </>
    );
  }

  const wanted = first(sp.cakupan);
  const scope = wanted && scopes.includes(wanted) ? wanted : scopes[0];
  const keys = seriesKeysFor(scope);
  const [clusters, outlets, allArticles, series] = await Promise.all([
    listClusters(clusterDate, scope),
    listOutlets(outletDate, scope),
    clusterDate ? listKeyArticles(clusterDate) : Promise.resolve([]),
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

      <FallbackNote from={clusterDate ?? outletDate} date={date} className="mb-4" />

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
        >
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

      {live}

      <h2 className="mb-3 text-md font-bold text-fg">Bukti media</h2>
      <FallbackNote from={outletDate} date={date} className="mb-4" />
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

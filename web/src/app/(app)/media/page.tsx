import { notFound } from "next/navigation";
import { Card, Drawer, EmptyState, FallbackNote, KPI, KPIRow, PageHeader, Reveal, SectionLegend, Tabs, type LegendItem } from "@/components/ui";
import { ClusterDetail } from "@/components/media/ClusterDetail";
import { ClusterCard, MediaEvidence } from "@/components/media/CuratedSections";
import { LiveSection } from "@/components/media/LiveSection";
import { TrendChart } from "@/components/media/TrendChart";
import { VolumeBars } from "@/components/media/VolumeBars";
import {
  articleScope,
  buildTrend,
  lastNDays,
  latestWithDelta,
  mediaRangeTakeaway,
  mediaScopeName,
  mediaScopeTab,
  mediaTakeaway,
  seriesKeysFor,
  volumePerDay,
  type ArticleRow,
  type ClusterRow,
} from "@/components/media/model";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { withParams, type SearchRecord } from "@/components/people/url";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtTime } from "@/lib/format";
import { fmtWindow } from "@/lib/live";
import { first, type SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { getLiveWindow, getOutletVolume, listLiveByIssue } from "@/lib/queries/live";
import { getSeriesWindow, latestMediaEdition, listClusters, listKeyArticles, listMediaScopes, listOutlets } from "@/lib/queries/media";
import { articleStats, resolvePageRange, type PageRange } from "@/lib/queries/range";
import { coverage, fmtCoverage, fmtSpan, rangeDays, rangeLabel, rangeParams } from "@/lib/range";
import { editionLabel } from "@/lib/running";
import { getRunning } from "@/lib/edition";

const QUESTION = "Media mana yang membentuk narasi?";
const TREND_DAYS = 7;
const LIVE_OUTLETS = 12;
const LIVE_PER_ISSUE = 3;
const LIVE_ISSUES = 6;

/** Curated media sections of one (fallback) edition, for the selected scope (?cakupan=). */
async function loadCurated(clusterDate: string | null, outletDate: string | null, sp: SearchRecord) {
  const scopes = await listMediaScopes(clusterDate, outletDate);
  if (scopes.length === 0) return null;
  const wanted = first(sp.cakupan);
  const scope = wanted && scopes.includes(wanted) ? wanted : scopes[0];
  const [clusters, outlets, allArticles] = await Promise.all([
    listClusters(clusterDate, scope),
    listOutlets(outletDate, scope),
    clusterDate ? listKeyArticles(clusterDate) : Promise.resolve([]),
  ]);
  const articles = allArticles.filter((a) => articleScope(a, scopes) === scope);
  const klasterKey = first(sp.klaster);
  const cluster = klasterKey ? clusters.find((c) => c.key === klasterKey) : undefined;
  if (klasterKey && !cluster) notFound();
  return { scopes, scope, clusters, outlets, articles, cluster };
}

function ClusterDrawer({
  cluster,
  scope,
  articles,
  sp,
  keep,
}: {
  cluster: ClusterRow;
  scope: string;
  articles: ArticleRow[];
  sp: SearchRecord;
  keep: SearchRecord;
}) {
  return (
    <Drawer
      closeHref={withParams("/media", sp, { klaster: null })}
      eyebrow={`Klaster · ${cluster.window ?? mediaScopeName(scope)}`}
      title={cluster.name}
      size="lg"
    >
      <ClusterDetail cluster={cluster} articles={articles.filter((a) => a.clusterKey === cluster.key)} keep={keep} />
    </Drawer>
  );
}

export default async function MediaPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (!page) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Media & Bukti" />
        <EditionEmpty what="Ringkasan media" date={null} latest={null} path="/media" />
      </>
    );
  }
  if (page.state.mode === "range") return <MediaRange page={page} sp={sp} userId={user.id} />;
  const date = page.state.date;

  // Curated sections fall back to the latest edition that has them; the live layer follows the selected edition.
  const [clusterDate, outletDate, win] = await Promise.all([
    latestEditionWith("clusters", date),
    latestEditionWith("outlet_stats", date),
    getLiveWindow(date),
  ]);
  const [curated, volume, liveGroups] = await Promise.all([
    loadCurated(clusterDate, outletDate, sp),
    getOutletVolume(win, LIVE_OUTLETS),
    listLiveByIssue(win, LIVE_PER_ISSUE),
  ]);
  const keep = { d: date };
  const live = (
    <LiveSection volume={volume} groups={liveGroups.slice(0, LIVE_ISSUES)} win={win} keep={keep} className="mb-10" />
  );
  if (!curated) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Media & Bukti" meta={editionLabel(date, await getRunning(), true)} />
        {live}
        <EditionEmpty what="Ringkasan media" date={date} latest={await latestMediaEdition()} path="/media" />
      </>
    );
  }

  const { scopes, scope, clusters, outlets, articles, cluster } = curated;
  const keys = seriesKeysFor(scope);
  const series = await getSeriesWindow([keys.score, keys.volume], date, TREND_DAYS);
  const scorePoints = series.points.get(keys.score) ?? [];
  const latest = latestWithDelta(scorePoints);
  const trend = buildTrend(lastNDays(date, TREND_DAYS), scorePoints, series.points.get(keys.volume) ?? []);
  const hasVolume = trend.some((p) => p.volume !== null);
  const hasScore = trend.some((p) => p.score !== null);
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
        meta={`${editionLabel(date, await getRunning(), true)} · ${mediaScopeName(scope)}`}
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
        <ClusterCard clusters={clusters} scope={scope} sp={sp} />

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
      <MediaEvidence outlets={outlets} articles={articles} sp={sp} />

      {cluster && <ClusterDrawer cluster={cluster} scope={scope} articles={articles} sp={sp} keep={keep} />}
    </>
  );
}

/**
 * Range mode: pipeline volume per day, per outlet and per issue over the span (only days with articles count;
 * coverage is stated), then the curated clusters and evidence from the latest curated edition up to the span's end.
 */
async function MediaRange({ page, sp, userId }: { page: PageRange; sp: SearchRecord; userId: string }) {
  const { span } = page;
  const [art, clusterDate, outletDate] = await Promise.all([
    articleStats(page, { outlets: LIVE_OUTLETS, issues: LIVE_ISSUES, perIssue: LIVE_PER_ISSUE }),
    latestEditionWith("clusters", span.to),
    latestEditionWith("outlet_stats", span.to),
  ]);
  const curated = await loadCurated(clusterDate, outletDate, sp);
  const keep = rangeParams(page.state, page.latest);
  if (curated?.cluster) await auditView(userId, "/media", { ...keep, cluster: curated.cluster.key });

  const covered = coverage(
    art.perDay.map((d) => d.date),
    span,
  );
  const days = covered.available;
  // The latest edition's news day is still running: its bar is partial.
  const partialDay = span.to === page.latest ? span.to : null;
  const partialNote = `Hari berjalan, s.d. ${fmtTime(page.window.to)}`;

  return (
    <>
      <PageHeader
        eyebrow={QUESTION}
        meta={`Pipeline · ${rangeLabel(page.state)} · ${fmtCoverage(covered)}`}
        title={mediaRangeTakeaway(art.perDay, art.outlets)}
      />

      <KPIRow className="mb-8">
        <KPI label="Artikel" value={art.total} hint="semua media pipeline" />
        <KPI
          label="Terkait isu"
          value={art.total ? Math.round((art.tagged / art.total) * 100) : null}
          unit="%"
          hint="cocok dengan isu terpantau"
        />
        <KPI
          label="Rata-rata per hari"
          value={days ? Math.round(art.total / days) : null}
          hint="atas hari yang berdata"
        />
      </KPIRow>

      <Card
        title="Volume per hari"
        description="Artikel per hari berita (07.00–07.00 WIB)"
        meta={fmtWindow(page.window)}
        className="mb-10 min-w-0"
      >
        {art.total ? (
          <>
            <VolumeBars
              points={volumePerDay(rangeDays(span), art.perDay)}
              partialDay={partialDay}
              partialNote={partialNote}
              summary={`Artikel pipeline per hari, ${fmtSpan(span.from, span.to)}. ${fmtCoverage(covered)}.`}
            />
            {partialDay && art.perDay.some((d) => d.date === partialDay) && (
              <p className="mt-3 text-xs text-fg-subtle">Batang terakhir lebih pucat: {partialNote.toLowerCase()}.</p>
            )}
          </>
        ) : (
          <EmptyState description="Belum ada berita pipeline dalam rentang ini." />
        )}
      </Card>

      {art.total > 0 && (
        <LiveSection
          volume={art}
          groups={art.issues}
          win={page.window}
          keep={keep}
          title="Media dan isu dalam rentang"
          meta={`Pipeline · ${fmtSpan(span.from, span.to)}`}
          className="mb-12"
        />
      )}

      <h2 className="mb-3 text-md font-bold text-fg">Analisis kurasi</h2>
      {curated ? (
        <>
          <CuratedNote from={clusterDate ?? outletDate} span={span} className="mb-4" />
          {curated.scopes.length > 1 && (
            <Tabs
              param="cakupan"
              label="Cakupan media"
              className="mb-6"
              tabs={curated.scopes.map((s) => ({ value: s, label: mediaScopeTab(s) }))}
            />
          )}
          <Reveal className="mb-10">
            <ClusterCard clusters={curated.clusters} scope={curated.scope} sp={sp} />
          </Reveal>
          <h3 className="mb-3 text-md font-bold text-fg">Bukti media</h3>
          {outletDate !== clusterDate && <CuratedNote from={outletDate} span={span} className="mb-4" />}
          <MediaEvidence outlets={curated.outlets} articles={curated.articles} sp={sp} />
          {curated.cluster && (
            <ClusterDrawer cluster={curated.cluster} scope={curated.scope} articles={curated.articles} sp={sp} keep={keep} />
          )}
        </>
      ) : (
        <EmptyState description="Belum ada edisi kurasi yang memuat klaster atau media sampai akhir rentang ini." />
      )}
    </>
  );
}

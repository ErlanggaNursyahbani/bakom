import { notFound } from "next/navigation";
import {
  BlufCard,
  Card,
  Drawer,
  EmptyState,
  FallbackNote,
  KPI,
  KPIRow,
  PageHeader,
  Reveal,
  SectionLegend,
  StatusChip,
  Tabs,
  type LegendItem,
} from "@/components/ui";
import { AnalyzeTopic } from "@/components/media/AnalyzeTopic";
import { ClusterDetail } from "@/components/media/ClusterDetail";
import { ClusterCard, MediaEvidence } from "@/components/media/CuratedSections";
import { OutletMap } from "@/components/media/OutletMap";
import { PipelineSections } from "@/components/media/PipelineSections";
import { TrendChart } from "@/components/media/TrendChart";
import { VolumeBars } from "@/components/media/VolumeBars";
import {
  articleScope,
  buildTrend,
  chronologyGrid,
  lastNDays,
  latestWithDelta,
  mediaRangeTakeaway,
  mediaScopeName,
  mediaScopeTab,
  mediaTakeaway,
  sentimentShares,
  seriesKeysFor,
  volumePerDay,
  type ArticleRow,
  type ClusterRow,
} from "@/components/media/model";
import { chronoWindow, evidenceFilter, parseTopic } from "@/components/media/topic";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { withParams, type SearchRecord } from "@/components/people/url";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtNumber, fmtSigned, fmtTime } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import { first, type SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { getLiveWindow, getOutletVolume, listLiveByIssue } from "@/lib/queries/live";
import {
  getSeriesWindow,
  getSocialWatch,
  latestMediaEdition,
  listClusters,
  listIssueChronology,
  listIssueSentiment,
  listKeyArticles,
  listMediaScopes,
  listOutlets,
} from "@/lib/queries/media";
import { analyzeTopic, listEvidence, listHotKeywords } from "@/lib/queries/media-topic";
import { getViralConfig } from "@/lib/settings";
import { articleStats, resolvePageRange, type PageRange } from "@/lib/queries/range";
import { addDays, coverage, fmtCoverage, fmtSpan, rangeDays, rangeLabel, rangeParams } from "@/lib/range";
import { editionLabel } from "@/lib/running";
import { getRunning } from "@/lib/edition";

const QUESTION = "Media mana yang membentuk narasi?";
const TREND_DAYS = 7;
const LIVE_OUTLETS = 12;
const LIVE_ISSUES = 6;
/** Newest articles per issue fed to the evidence wall (it shows the 12 newest across issues). */
const WALL_PER_ISSUE = 2;
/** Issues in the topic chronology. */
const CHRONO_ISSUES = 10;
/** Most engaged social posts listed. */
const SOCIAL_TOP = 5;
/** Cards on the evidence wall. */
const WALL_ITEMS = 12;
/** Keyword chips under Analyze Topic, read from the window's last 24 hours (a week of headlines costs ~1 s). */
const HOT_KEYWORDS = 8;
const HOT_WINDOW_MS = 24 * 3_600_000;

/** News window ending at `to` that covers the `days` news days (07.00 WIB the day before the first one). */
function newsWindow(days: string[], to: Date): LiveWindow {
  return { from: new Date(`${addDays(days[0], -1)}T07:00:00+07:00`), to };
}

/**
 * Analyze Topic (?analisis=) over window `w`: the validated query, its result, the hottest headline keywords and the VM
 * thresholds. A submitted analysis is audited (page view with `analisis: true`; the typed text is not stored).
 */
async function loadTopic(sp: SearchRecord, w: LiveWindow, date: string, userId: string, view: Record<string, unknown>) {
  const query = parseTopic(first(sp.analisis));
  const [result, keywords, cfg] = await Promise.all([
    query?.ok ? analyzeTopic(w, query.terms, date) : null,
    listHotKeywords({ from: new Date(Math.max(w.from.getTime(), w.to.getTime() - HOT_WINDOW_MS)), to: w.to }, HOT_KEYWORDS),
    getViralConfig(),
  ]);
  if (query?.ok) await auditView(userId, "/media", { ...view, analisis: true });
  return { query, result, keywords, cfg };
}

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
  // Sentiment and chronology read the TREND_DAYS news days ending at the edition (the labels are sparse per day).
  const weekWin = newsWindow(lastNDays(date, TREND_DAYS), win.to);
  const chronoDays = lastNDays(date, chronoWindow(first(sp.kronologi)));
  const wall = evidenceFilter(first(sp.bukti));
  const [curated, volume, liveGroups, sentiment, chronology, running, social, evidence, topic] = await Promise.all([
    loadCurated(clusterDate, outletDate, sp),
    getOutletVolume(win, LIVE_OUTLETS),
    listLiveByIssue(win, WALL_PER_ISSUE),
    listIssueSentiment(weekWin),
    listIssueChronology(newsWindow(chronoDays, win.to), date),
    getRunning(),
    getSocialWatch(win, SOCIAL_TOP),
    listEvidence(win, wall, WALL_ITEMS),
    loadTopic(sp, weekWin, date, user.id, { d: date }),
  ]);
  const keep = { d: date };
  const pipeline = (
    <PipelineSections
      win={win}
      weekLabel={`${TREND_DAYS} hari s.d. ${fmtDate(date, "d MMM")}`}
      volume={volume}
      evidence={evidence}
      evidenceFilter={wall}
      sentiment={sentimentShares(sentiment)}
      labelsInterim={sentiment.some((r) => r.interim > 0)}
      days={chronoDays}
      chronology={chronologyGrid(chronoDays, chronology, CHRONO_ISSUES)}
      chronoLabel={`${chronoDays.length} hari s.d. ${fmtDate(date, "d MMM")}`}
      chronoWindows
      partialDay={running?.date === date ? date : null}
      keep={keep}
      social={social}
    >
      <AnalyzeTopic {...topic} sp={sp} windowLabel={`${TREND_DAYS} hari s.d. ${fmtDate(date, "d MMM")}`} date={date} />
    </PipelineSections>
  );
  if (!curated) {
    return (
      <div className="space-y-6 md:space-y-8">
        <PageHeader eyebrow={QUESTION} title="Media & Bukti" meta={editionLabel(date, running, true)} />
        {pipeline}
        <EditionEmpty what="Ringkasan media" date={date} latest={await latestMediaEdition()} path="/media" />
      </div>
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
  const topIssue = liveGroups[0];

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`Media daring · ${editionLabel(date, running)}`}
        title={mediaTakeaway(scope, latest?.value ?? null, clusters)}
        status={
          latest
            ? {
                label: "Score media",
                value: fmtSigned(latest.value, { digits: 0 }),
                tone: latest.value > 5 ? "positive" : latest.value < -5 ? "negative" : "default",
                chip: <StatusChip tone="accent">{fmtNumber(clusters.length)} klaster</StatusChip>,
              }
            : undefined
        }
        meta={`${mediaScopeName(scope)} · Score Narasi per ${latest ? fmtDate(latest.day, "d MMM") : "—"}`}
      >
        {volume.total > 0 ? (
          <>
            <span className="num">{fmtNumber(volume.total)}</span> artikel pipeline dalam jendela edisi,{" "}
            <span className="num">{fmtNumber(volume.tagged)}</span> terkait isu terpantau
            {topIssue ? `; paling ramai: ${topIssue.label}.` : "."}
            {social.total > 0
              ? ` Media sosial: ${fmtNumber(social.total)} unggahan TikTok/Instagram dalam jendela yang sama.`
              : " Media sosial belum terhubung, jadi kesimpulan ini hanya dari berita daring."}
          </>
        ) : (
          "Belum ada berita pipeline pada jendela edisi ini; kesimpulan dari analisis kurasi."
        )}
      </BlufCard>

      <FallbackNote from={clusterDate ?? outletDate} date={date} />

      {scopes.length > 1 && (
        <Tabs param="cakupan" label="Cakupan media" tabs={scopes.map((s) => ({ value: s, label: mediaScopeTab(s) }))} />
      )}

      <KPIRow>
        <KPI
          label="Score Narasi"
          value={latest ? fmtSigned(latest.value, { digits: 0 }) : null}
          delta={latest?.delta}
          tone={latest ? (latest.value < 0 ? "alert" : "positive") : "default"}
          hint={latest ? `per ${fmtDate(latest.day, "d MMM")}, vs hari sebelumnya` : "Belum ada data"}
        />
        <KPI
          label="Klaster bernada negatif"
          value={clusters.length ? clusters.filter((c) => c.score !== null && c.score < 0).length : null}
          tone="orange"
          hint={clusters.length ? `dari ${clusters.length} klaster` : undefined}
        />
        <KPI
          label="Media bernada negatif"
          value={outlets.length ? outlets.filter((o) => o.score !== null && o.score < 0).length : null}
          tone="gold"
          hint={outlets.length ? `dari ${outlets.length} media terpantau` : undefined}
          href={withParams("/media", sp, { lihat: null, urut: "score:asc" })}
        />
        <KPI
          label="Artikel kunci negatif"
          value={articles.length ? articles.filter((a) => a.sentiment === "negatif").length : null}
          tone="blue"
          hint={articles.length ? `dari ${articles.length} artikel kunci` : undefined}
          href={withParams("/media", sp, { lihat: "artikel", sent: "negatif" })}
        />
      </KPIRow>

      <Reveal className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ClusterCard clusters={clusters} scope={scope} sp={sp} />

        <Card
          title="Tren 7 hari"
          description={series.labels.get(keys.score)?.label ?? mediaScopeName(scope)}
          className="min-w-0 lg:self-start"
        >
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

      <OutletMap outlets={outlets} scope={scope} />

      {pipeline}

      <section aria-labelledby="bukti-h">
        <h2 id="bukti-h" className="mb-3 font-display text-md font-black text-fg">
          Bukti media · {mediaScopeTab(scope)}
        </h2>
        <FallbackNote from={outletDate} date={date} className="mb-4" />
        <MediaEvidence outlets={outlets} articles={articles} sp={sp} />
      </section>

      {cluster && <ClusterDrawer cluster={cluster} scope={scope} articles={articles} sp={sp} keep={keep} />}
    </div>
  );
}

/**
 * Range mode: pipeline volume per day, per outlet and per issue over the span (only days with articles count;
 * coverage is stated), then the curated clusters and evidence from the latest curated edition up to the span's end.
 */
async function MediaRange({ page, sp, userId }: { page: PageRange; sp: SearchRecord; userId: string }) {
  const { span } = page;
  const keep = rangeParams(page.state, page.latest);
  const wall = evidenceFilter(first(sp.bukti));
  const [art, clusterDate, outletDate, sentiment, chronology, social, evidence, topic] = await Promise.all([
    articleStats(page, {
      outlets: LIVE_OUTLETS,
      issues: LIVE_ISSUES,
      perIssue: WALL_PER_ISSUE,
    }),
    latestEditionWith("clusters", span.to),
    latestEditionWith("outlet_stats", span.to),
    listIssueSentiment(page.window),
    listIssueChronology(page.window, span.to),
    getSocialWatch(page.window, SOCIAL_TOP),
    listEvidence(page.window, wall, WALL_ITEMS),
    loadTopic(sp, page.window, span.to, userId, keep),
  ]);
  const curated = await loadCurated(clusterDate, outletDate, sp);
  if (curated?.cluster)
    await auditView(userId, "/media", {
      ...keep,
      cluster: curated.cluster.key,
    });

  const covered = coverage(
    art.perDay.map((d) => d.date),
    span,
  );
  const days = covered.available;
  // The latest edition's news day is still running: its bar is partial.
  const partialDay = span.to === page.latest ? span.to : null;
  const partialNote = `Hari berjalan, s.d. ${fmtTime(page.window.to)}`;

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`Media daring · ${rangeLabel(page.state)}`}
        title={mediaRangeTakeaway(art.perDay, art.outlets)}
        meta={`Pipeline · ${fmtCoverage(covered)}`}
      >
        <span className="num">{fmtNumber(art.total)}</span> artikel pipeline dalam rentang ini.
        {social.total > 0
          ? ` Media sosial: ${fmtNumber(social.total)} unggahan TikTok/Instagram dalam rentang yang sama.`
          : " Media sosial belum terhubung, jadi rangkuman ini hanya dari berita daring."}
      </BlufCard>

      <KPIRow>
        <KPI label="Artikel" value={art.total} hint="semua media pipeline" />
        <KPI
          label="Terkait isu"
          value={art.total ? Math.round((art.tagged / art.total) * 100) : null}
          unit="%"
          hint="cocok dengan isu terpantau"
        />
        <KPI label="Rata-rata per hari" value={days ? Math.round(art.total / days) : null} hint="atas hari yang berdata" />
      </KPIRow>

      <Card
        title="Volume per hari"
        description="Artikel per hari berita (07.00–07.00 WIB)"
        meta={fmtWindow(page.window)}
        className="min-w-0"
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
        <PipelineSections
          win={page.window}
          weekLabel={fmtSpan(span.from, span.to)}
          volume={art}
          evidence={evidence}
          evidenceFilter={wall}
          sentiment={sentimentShares(sentiment)}
          labelsInterim={sentiment.some((r) => r.interim > 0)}
          days={rangeDays(span)}
          chronology={chronologyGrid(rangeDays(span), chronology, CHRONO_ISSUES)}
          chronoLabel={fmtSpan(span.from, span.to)}
          chronoWindows={false}
          partialDay={partialDay}
          keep={keep}
          social={social}
        >
          <AnalyzeTopic {...topic} sp={sp} windowLabel={fmtSpan(span.from, span.to)} date={span.to} />
        </PipelineSections>
      )}

      <section aria-labelledby="kurasi-h">
        <h2 id="kurasi-h" className="mb-3 font-display text-md font-black text-fg">
          Analisis kurasi
        </h2>
        {curated ? (
          <>
            <CuratedNote from={clusterDate ?? outletDate} span={span} className="mb-4" />
            {curated.scopes.length > 1 && (
              <Tabs
                param="cakupan"
                label="Cakupan media"
                className="mb-6"
                tabs={curated.scopes.map((s) => ({
                  value: s,
                  label: mediaScopeTab(s),
                }))}
              />
            )}
            <Reveal className="mb-10">
              <ClusterCard clusters={curated.clusters} scope={curated.scope} sp={sp} />
            </Reveal>
            <OutletMap outlets={curated.outlets} scope={curated.scope} />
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
      </section>
    </div>
  );
}

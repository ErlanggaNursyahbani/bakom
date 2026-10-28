"use client";

import { notFound, useSearchParams } from "next/navigation";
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
import { PageSkeleton } from "@/components/ui/Skeleton";
import { AnalyzeTopic } from "@/components/media/AnalyzeTopic";
import { ClusterDetail } from "@/components/media/ClusterDetail";
import { ClusterCard, MediaEvidence } from "@/components/media/CuratedSections";
import { OutletMap } from "@/components/media/OutletMap";
import { PipelineSections } from "@/components/media/PipelineSections";
import { TrendChart } from "@/components/media/TrendChart";
import { VolumeBars } from "@/components/media/VolumeBars";
import {
  buildTrend,
  chronologyGrid,
  lastNDays,
  latestWithDelta,
  mediaRangeTakeaway,
  mediaScopeName,
  mediaScopeTab,
  mediaTakeaway,
  sentimentShares,
  volumePerDay,
  type ArticleRow,
  type ClusterRow,
} from "@/components/media/model";
import { chronoWindow, evidenceFilter } from "@/components/media/topic";
import { spRecord, toWindow } from "@/components/olr/kl/client";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { withParams, type SearchRecord } from "@/components/people/url";
import { fmtDate, fmtNumber, fmtSigned, fmtTime } from "@/lib/format";
import { fmtWindow } from "@/lib/live";
import { useOlr, useOlrAuditView } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { OlrMedia, OlrMediaPage } from "@/lib/olr/types";
import type { PageRange } from "@/lib/queries/range";
import { coverage, fmtCoverage, fmtSpan, rangeDays, rangeLabel } from "@/lib/range";

// OLR build: Media & Bukti rendered in the browser from one GET /api/olr/media call (the params that change the
// queries are part of it). Same sections as (app)/media/page.tsx; the cluster drawer (?klaster=) is drawn from the
// payload. The page writes production's audit entries (submitted analysis, opened cluster) for every URL it shows.

const QUESTION = "Media mana yang membentuk narasi?";
const TREND_DAYS = 7;
const CHRONO_ISSUES = 10;

type DayPage = Extract<OlrMediaPage, { mode: "day" }>;
type RangePage = Extract<OlrMediaPage, { mode: "range" }>;

/** The ?klaster= drawer (its articles are in the payload): unknown in the curated clusters → 404, as on the server page. */
function findCluster(params: URLSearchParams, clusters: ClusterRow[] | undefined): ClusterRow | undefined {
  const key = params.get("klaster");
  if (!key || !clusters) return undefined;
  const cluster = clusters.find((c) => c.key === key);
  if (!cluster) notFound();
  return cluster;
}

function ClusterDrawer({ cluster, scope, articles, sp, keep }: { cluster: ClusterRow; scope: string; articles: ArticleRow[]; sp: SearchRecord; keep: SearchRecord }) {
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

function MediaDay({ p, sp, params }: { p: DayPage; sp: SearchRecord; params: URLSearchParams }) {
  const { date, curated, social, volume } = p;
  const win = toWindow(p.window);
  const cluster = findCluster(params, curated?.clusters);
  const chronoDays = lastNDays(date, chronoWindow(params.get("kronologi") ?? undefined));
  const keep = { d: date };
  const pipeline = (
    <PipelineSections
      win={win}
      weekLabel={`${TREND_DAYS} hari s.d. ${fmtDate(date, "d MMM")}`}
      volume={volume}
      evidence={p.evidence}
      evidenceFilter={evidenceFilter(params.get("bukti") ?? undefined)}
      sentiment={sentimentShares(p.sentiment)}
      labelsInterim={p.sentiment.some((r) => r.interim > 0)}
      days={chronoDays}
      chronology={chronologyGrid(chronoDays, p.chronology, CHRONO_ISSUES)}
      chronoLabel={`${chronoDays.length} hari s.d. ${fmtDate(date, "d MMM")}`}
      chronoWindows
      partialDay={p.partialDay}
      keep={keep}
      social={social}
    >
      <AnalyzeTopic {...p.topic} sp={sp} windowLabel={`${TREND_DAYS} hari s.d. ${fmtDate(date, "d MMM")}`} date={date} />
    </PipelineSections>
  );
  if (!curated || !p.series) {
    return (
      <div className="space-y-6 md:space-y-8">
        <PageHeader eyebrow={QUESTION} title="Media & Bukti" meta={p.dayMeta} />
        {pipeline}
        <EditionEmpty what="Ringkasan media" date={date} latest={p.latestMedia} path="/media" />
      </div>
    );
  }

  const { scopes, scope, clusters, outlets, articles } = curated;
  const { series } = p;
  const latest = latestWithDelta(series.score);
  const trend = buildTrend(lastNDays(date, TREND_DAYS), series.score, series.volume);
  const hasVolume = trend.some((t) => t.volume !== null);
  const hasScore = trend.some((t) => t.score !== null);
  const trendLegend: LegendItem[] = [
    ...(hasVolume ? [{ label: series.volumeLabel ?? "Volume harian", color: "var(--chart-2)" }] : []),
    { label: "Score Narasi harian", color: "var(--chart-1)", shape: "line" as const },
    { label: "Nol (berimbang)", color: "var(--line-strong)", shape: "dash" as const },
  ];

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`Media daring · ${p.eyebrow}`}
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
            {p.topIssue ? `; paling ramai: ${p.topIssue}.` : "."}
            {social.total > 0
              ? ` Media sosial: ${fmtNumber(social.total)} unggahan TikTok/Instagram dalam jendela yang sama.`
              : " Media sosial belum terhubung, jadi kesimpulan ini hanya dari berita daring."}
          </>
        ) : (
          "Belum ada berita pipeline pada jendela edisi ini; kesimpulan dari analisis kurasi."
        )}
      </BlufCard>

      <FallbackNote from={p.clusterDate ?? p.outletDate} date={date} />

      {scopes.length > 1 && <Tabs param="cakupan" label="Cakupan media" tabs={scopes.map((s) => ({ value: s, label: mediaScopeTab(s) }))} />}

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

        <Card title="Tren 7 hari" description={series.scoreLabel ?? mediaScopeName(scope)} className="min-w-0 lg:self-start">
          {hasScore || hasVolume ? (
            <>
              <SectionLegend items={trendLegend} className="mb-3" />
              <TrendChart
                points={trend}
                volumeUnit={series.volumeUnit ?? undefined}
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
        <FallbackNote from={p.outletDate} date={date} className="mb-4" />
        <MediaEvidence outlets={outlets} articles={articles} sp={sp} />
      </section>

      {cluster && <ClusterDrawer cluster={cluster} scope={scope} articles={articles} sp={sp} keep={keep} />}
    </div>
  );
}

function MediaRange({ p, sp, params }: { p: RangePage; sp: SearchRecord; params: URLSearchParams }) {
  const page = p.range as unknown as PageRange;
  const { span } = page;
  const win = toWindow(page.window);
  const { art, keep, curated, social } = p;
  const cluster = findCluster(params, curated?.clusters);
  const covered = coverage(
    art.perDay.map((d) => d.date),
    span,
  );
  const days = covered.available;
  const partialDay = span.to === page.latest ? span.to : null;
  const partialNote = `Hari berjalan, s.d. ${fmtTime(win.to)}`;

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard eyebrow={`Media daring · ${rangeLabel(page.state)}`} title={mediaRangeTakeaway(art.perDay, art.outlets)} meta={`Pipeline · ${fmtCoverage(covered)}`}>
        <span className="num">{fmtNumber(art.total)}</span> artikel pipeline dalam rentang ini.
        {social.total > 0
          ? ` Media sosial: ${fmtNumber(social.total)} unggahan TikTok/Instagram dalam rentang yang sama.`
          : " Media sosial belum terhubung, jadi rangkuman ini hanya dari berita daring."}
      </BlufCard>

      <KPIRow>
        <KPI label="Artikel" value={art.total} hint="semua media pipeline" />
        <KPI label="Terkait isu" value={art.total ? Math.round((art.tagged / art.total) * 100) : null} unit="%" hint="cocok dengan isu terpantau" />
        <KPI label="Rata-rata per hari" value={days ? Math.round(art.total / days) : null} hint="atas hari yang berdata" />
      </KPIRow>

      <Card title="Volume per hari" description="Artikel per hari berita (07.00–07.00 WIB)" meta={fmtWindow(win)} className="min-w-0">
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
          win={win}
          weekLabel={fmtSpan(span.from, span.to)}
          volume={art}
          evidence={p.evidence}
          evidenceFilter={evidenceFilter(params.get("bukti") ?? undefined)}
          sentiment={sentimentShares(p.sentiment)}
          labelsInterim={p.sentiment.some((r) => r.interim > 0)}
          days={rangeDays(span)}
          chronology={chronologyGrid(rangeDays(span), p.chronology, CHRONO_ISSUES)}
          chronoLabel={fmtSpan(span.from, span.to)}
          chronoWindows={false}
          partialDay={partialDay}
          keep={keep}
          social={social}
        >
          <AnalyzeTopic {...p.topic} sp={sp} windowLabel={fmtSpan(span.from, span.to)} date={span.to} />
        </PipelineSections>
      )}

      <section aria-labelledby="kurasi-h">
        <h2 id="kurasi-h" className="mb-3 font-display text-md font-black text-fg">
          Analisis kurasi
        </h2>
        {curated ? (
          <>
            <CuratedNote from={p.clusterDate ?? p.outletDate} span={span} className="mb-4" />
            {curated.scopes.length > 1 && (
              <Tabs param="cakupan" label="Cakupan media" className="mb-6" tabs={curated.scopes.map((s) => ({ value: s, label: mediaScopeTab(s) }))} />
            )}
            <Reveal className="mb-10">
              <ClusterCard clusters={curated.clusters} scope={curated.scope} sp={sp} />
            </Reveal>
            <OutletMap outlets={curated.outlets} scope={curated.scope} />
            <h3 className="mb-3 text-md font-bold text-fg">Bukti media</h3>
            {p.outletDate !== p.clusterDate && <CuratedNote from={p.outletDate} span={span} className="mb-4" />}
            <MediaEvidence outlets={curated.outlets} articles={curated.articles} sp={sp} />
            {cluster && <ClusterDrawer cluster={cluster} scope={curated.scope} articles={curated.articles} sp={sp} keep={keep} />}
          </>
        ) : (
          <EmptyState description="Belum ada edisi kurasi yang memuat klaster atau media sampai akhir rentang ini." />
        )}
      </section>
    </div>
  );
}

export default function MediaPage() {
  const params = useSearchParams();
  const q = useOlr<OlrMedia>(olrApi.media(params));
  // media/page.tsx audits a submitted analysis and an opened cluster drawer on every render (view = ?d or the range).
  const cur = q.isStale ? undefined : (q.data?.page as OlrMediaPage | null | undefined);
  const view = cur ? (cur.mode === "day" ? { d: cur.date } : cur.keep) : {};
  const klaster = params.get("klaster");
  const key = params.toString();
  useOlrAuditView(cur?.topic.query?.ok ? "/media" : null, { ...view, analisis: true }, key);
  useOlrAuditView(klaster && cur?.curated?.clusters.some((c) => c.key === klaster) ? "/media" : null, { ...view, cluster: klaster }, key);
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  const page = q.data.page as OlrMediaPage | null;
  const sp = spRecord(params);
  return (
    <div>
      {!page ? (
        <>
          <PageHeader eyebrow={QUESTION} title="Media & Bukti" />
          <EditionEmpty what="Ringkasan media" date={null} latest={null} path="/media" />
        </>
      ) : page.mode === "range" ? (
        <MediaRange p={page} sp={sp} params={params} />
      ) : (
        <MediaDay p={page} sp={sp} params={params} />
      )}
    </div>
  );
}

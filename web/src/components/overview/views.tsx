import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, ExternalLink, FileText } from "lucide-react";
import {
  BarList,
  ButtonLink,
  Chip,
  EmptyState,
  FallbackNote,
  InterimSentimentNote,
  LevelChip,
  PendingSentiment,
  SectionPanel,
  Table,
  VmMeter,
  meterParts,
  type ChipTone,
  type Column,
} from "@/components/ui";
import { ArticleList } from "@/components/issues/IssueEvidence";
import { Delta, IssueName, IssueStackList, Pct } from "@/components/issues/parts";
import {
  explainDrivers,
  fmtProvenance,
  hrefWith,
  issueHref,
  safeUrl,
  sentimentInterim,
  type IssueDrivers,
  type IssueRow,
  type QueryState,
} from "@/components/issues/model";
import { KeyArticles } from "@/components/media/KeyArticles";
import type { ArticleRow } from "@/components/media/model";
import type { AssignProps } from "@/components/org/AssignDrawer";
import { fmtDate, fmtNumber, fmtPercent, fmtSigned } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import { first } from "@/lib/page";
import type { ProvinceMapData } from "@/lib/queries/geo";
import type { LiveIssueGroup, OutletVolume } from "@/lib/queries/live";
import type { ArticleSentiment, CriticalIssueNotes, EditionNotes, IssueRecommendation, Overview } from "@/lib/queries/overview";
import type { IssueSeriesResult } from "@/lib/queries/range";
import { rangeDays } from "@/lib/range";
import { LEVEL_LABEL, type ViralConfig } from "@/lib/viral";
import { ArahanItems } from "./ArahanList";
import { HEAT_DAYS, TOP_ISSUES, heatSpan } from "./limits";
import { assignSource, firstSentence, fmtActors, sentimentShares } from "./model";
import { CriticalTabs } from "./OverviewControls";
import { ProvinceMap, type ProvinceMapProps } from "./ProvinceMap";
import { VmHeatmap } from "./VmHeatmap";
import { VmRankChart } from "./VmRankChart";

export { HEAT_DAYS, KEY_ARTICLES, LIVE_ISSUES, MAP_LAYERS, RECS, TOP_ISSUES, heatSpan, topByVm } from "./limits";

/*
 * Command Overview sections as pure views of their data (no queries, browser-safe). The server components in
 * Sections.tsx / DetailPanels.tsx load the data and render these; the OLR build renders them from its payload.
 */

const PRIORITY_TONE: Record<IssueRecommendation["priority"], ChipTone> = { P1: "negative-solid", P2: "orange", P3: "gold" };

/** listDailyRecommendations(date). */
export type DailyRecommendations = Awaited<ReturnType<typeof import("@/lib/queries/overview").listDailyRecommendations>>;

/* ---------- Geo-spatial ---------- */

/** "Sebaran isu & sentimen per provinsi" from getProvinceMap(win, hot.slice(0, MAP_LAYERS)). */
export function GeoSectionView({
  data,
  win,
  initialLayer,
  issueHrefs,
  loadHeadlines,
}: {
  data: ProvinceMapData;
  win: LiveWindow;
  initialLayer?: string;
  issueHrefs: Record<string, string>;
  loadHeadlines?: ProvinceMapProps["loadHeadlines"];
}) {
  return (
    <SectionPanel
      title="Sebaran isu & sentimen per provinsi"
      description="Berita pipeline yang menyebut provinsi, ibu kota atau kota besarnya. Net = % positif − % negatif berita berlabel; di bawah 10 berita berlabel tidak disimpulkan."
      meta={`${fmtNumber(data.scanned)} berita dipindai · ${fmtWindow(win)}`}
      actions={
        <Link href="/panduan#skor-provinsi" className="inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-fg-muted hover:text-accent-fg">
          <BookOpen aria-hidden className="size-4" />
          Cara menghitung
        </Link>
      }
    >
      {data.scanned === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada berita pipeline pada jendela ini." />
      ) : (
        <ProvinceMap layers={data.layers} initialLayer={initialLayer} issueHrefs={issueHrefs} loadHeadlines={loadHeadlines} />
      )}
    </SectionPanel>
  );
}

/* ---------- Viral Meter · isu teratas ---------- */

/** Five compact meter cards; a card opens the "Peta isu · Viral Meter" Detail panel. */
export function ViralTop({ rows, cfg }: { rows: IssueRow[]; cfg: ViralConfig }) {
  return (
    <SectionPanel
      title="Viral Meter · isu teratas"
      description={`Skala 0–100: di atas ${fmtNumber(cfg.tierRedMin)} siapkan respons, ${fmtNumber(cfg.tierGoldMin)}–${fmtNumber(cfg.tierRedMin)} pantau. Klik kartu untuk peta isu lengkap.`}
    >
      {rows.length === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada Viral Meter pada edisi ini." />
      ) : (
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Lima isu dengan Viral Meter tertinggi">
          {rows.map((r, i) => (
            <li key={r.key} className="min-w-0">
              <a
                href="#detail-peta"
                className="flex h-full flex-col gap-2.5 rounded-[var(--radius-md)] border border-line bg-surface p-3.5 transition-colors duration-[var(--dur-fast)] hover:border-accent-line hover:bg-accent-soft"
              >
                <span className="flex items-start gap-2">
                  <span className="num mt-0.5 text-xs font-bold text-fg-subtle">{i + 1}</span>
                  <span className="line-clamp-2 min-w-0 lg:min-h-[2lh] font-display font-extrabold text-fg">{r.label}</span>
                </span>
                <VmMeter vm={r.vm} cfg={cfg} />
                <span className="mt-auto flex flex-wrap items-center gap-2 text-sm">
                  {r.level ? <LevelChip level={r.level} /> : <span className="text-fg-subtle">Belum ada level</span>}
                  <span className="text-fg-subtle">
                    Δ <Delta value={r.delta} />
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </SectionPanel>
  );
}

/* ---------- Temuan kunci ---------- */

export function KeyFindings({ notes, date }: { notes: EditionNotes | null; date: string }) {
  const items = notes?.findings.slice(0, TOP_ISSUES) ?? [];
  return (
    <SectionPanel title="Temuan kunci" description="Dari Daily Brief kurasi; kalimat pertama tiap temuan. Versi lengkap ada di Detail.">
      {items.length === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada edisi kurasi yang memuat temuan kunci." />
      ) : (
        <>
          <FallbackNote from={notes!.date} date={date} className="mb-3" />
          <ol className="grid gap-x-8 md:grid-cols-2">
            {items.map((f, i) => (
              <li key={f.title + i} className="flex gap-3 border-b border-line py-3">
                <span
                  aria-hidden
                  className="num mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-soft text-xs font-bold text-blue-fg"
                >
                  {i + 1}
                </span>
                <p className="min-w-0 text-base text-fg-muted">
                  {f.title && <span className="font-display font-extrabold text-fg">{f.title} · </span>}
                  {firstSentence(f.body)}
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
    </SectionPanel>
  );
}


/* ---------- Isu kritis · analisis & rekomendasi ---------- */

/** One tab per top issue: key article, meter + kontra, analysis bullets, three recommendations with Tugaskan. */
export function CriticalIssuesView({
  rows,
  date,
  cfg,
  notes,
  drivers,
  assign,
}: {
  rows: IssueRow[];
  date: string;
  cfg: ViralConfig;
  notes: CriticalIssueNotes;
  /** What moved each issue, aligned with `rows`. */
  drivers: IssueDrivers[];
  /** The Tugaskan control of a recommendation (server: AssignButton; OLR: AssignDrawerButton from the payload). */
  assign: (props: AssignProps) => ReactNode;
}) {
  return (
    <SectionPanel
      eyebrow="Isu kritis · analisis & rekomendasi"
      title={`${fmtNumber(rows.length)} isu yang menentukan pesan 24–72 jam`}
      description="Pilih isu; panah kiri/kanan berpindah antar-isu."
    >
      {rows.length === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada isu dengan Viral Meter pada edisi ini." />
      ) : (
        <CriticalTabs
          label="Pilih isu kritis"
          tabs={rows.map((r, i) => ({
            key: r.key,
            label: r.label,
            dot: meterParts(r.vm, cfg)?.fill ?? "var(--neutral-mark)",
            panel: (
              <CriticalCard
                row={r}
                no={i + 1}
                of={rows.length}
                date={date}
                analysis={notes.analysis[r.key] ?? []}
                recs={notes.recs[r.key] ?? []}
                drivers={drivers[i]}
                cfg={cfg}
                assign={assign}
              />
            ),
          }))}
        />
      )}
    </SectionPanel>
  );
}

function CriticalCard({
  row: r,
  no,
  of,
  date,
  analysis,
  recs,
  drivers,
  cfg,
  assign,
}: {
  row: IssueRow;
  no: number;
  of: number;
  date: string;
  analysis: string[];
  recs: IssueRecommendation[];
  drivers: IssueDrivers;
  cfg: ViralConfig;
  assign: (props: AssignProps) => ReactNode;
}) {
  const key = drivers.headlines[0];
  const keyHref = safeUrl(key?.url);
  const why = explainDrivers(drivers);
  const context = r.trigger ?? r.summary;
  const bullets = analysis.length ? analysis.slice(0, 3) : [context, why?.volume, why?.outlets].filter((b): b is string => !!b);
  const recFrom = recs[0]?.editionDate ?? null;
  return (
    <article className="space-y-5 rounded-[var(--radius-lg)] border border-line bg-surface p-4 md:p-5">
      <header className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem] md:items-start">
        <div className="min-w-0">
          <p className="label-caps mb-1.5">
            Berita kunci · <span className="num">{no}/{of}</span>
          </p>
          {key ? (
            <>
              {keyHref ? (
                <a href={keyHref} target="_blank" rel="noopener noreferrer" className="group font-display text-md font-black text-pretty text-fg hover:text-accent-fg">
                  {key.title}
                  <ExternalLink aria-hidden className="ml-1.5 inline size-4 align-[-2px] text-fg-subtle group-hover:text-accent-fg" />
                </a>
              ) : (
                <p className="font-display text-md font-black text-pretty text-fg">{key.title}</p>
              )}
              <p className="meta mt-1">
                {[key.outlet, `dimuat ${fmtNumber(key.outlets)} media`].filter(Boolean).join(" · ")}
              </p>
            </>
          ) : (
            <p className="font-display text-md font-black text-pretty text-fg">{context ?? "Belum ada berita pipeline untuk isu ini di jendela edisi."}</p>
          )}
        </div>
        <div className="space-y-2 rounded-[var(--radius-md)] bg-sunken px-3 py-2.5">
          <VmMeter vm={r.vm} cfg={cfg} />
          <p className="flex items-center justify-between gap-2 text-sm text-fg-muted">
            Kontra
            {r.kontraPct === null ? (
              <PendingSentiment />
            ) : (
              <span className="num text-lg font-bold text-negative-fg">{fmtPercent(r.kontraPct, { digits: 0 })}</span>
            )}
          </p>
        </div>
      </header>

      <section aria-label={`Analisis ${r.label}`}>
        <h3 className="label-caps mb-2">Analisis</h3>
        <ul className="list-disc space-y-1.5 pl-5 text-base text-fg-muted marker:text-fg-subtle">
          <li>
            <span className="font-semibold text-fg">
              VM {fmtNumber(r.vm, { digits: 1 })}
              {r.level && ` · ${LEVEL_LABEL[r.level]}`}
              {r.delta !== null && ` · ${fmtSigned(r.delta, { digits: 1 })} dari edisi sebelumnya`}.
            </span>
          </li>
          {bullets.map((b) => (
            <li key={b} className="text-pretty">
              {b}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label={`Rekomendasi ${r.label}`}>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="label-caps">Rekomendasi · Arahan Tindakan Bakom</h3>
          {recFrom && <FallbackNote from={recFrom} date={date} />}
        </div>
        {recs.length === 0 ? (
          <p className="text-sm text-fg-subtle">Belum ada rekomendasi kurasi untuk isu ini sampai edisi ini.</p>
        ) : (
          <ol className="grid gap-3 lg:grid-cols-3">
            {recs.map((rec) => (
              <li key={rec.id} className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-md)] border border-line bg-panel p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-display text-sm font-extrabold text-accent-fg">{rec.timing ?? "Waktu belum ditentukan"}</p>
                  <Chip tone={PRIORITY_TONE[rec.priority]}>{rec.priority}</Chip>
                </div>
                <p className="text-base text-pretty text-fg">{rec.action}</p>
                {fmtActors(rec.actors) && (
                  <p className="text-sm text-fg-muted">
                    <span className="text-fg-subtle">Siapa: </span>
                    <span className="font-semibold">{fmtActors(rec.actors)}</span>
                  </p>
                )}
                <div className="mt-auto pt-1">
                  {assign({
                    editionDate: rec.editionDate,
                    source: assignSource(rec),
                    sourceRef: String(rec.id),
                    what: rec.action,
                    informed: rec.actors.join(", ") || null,
                    whenText: rec.timing,
                    priority: rec.priority,
                    isu: r.label,
                  })}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </article>
  );
}

/* ---------- Detail ---------- */

/** One collapsible Detail panel (`#detail-<id>`); its body is the old step view. */
export function DetailPanel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <details id={`detail-${id}`} data-detail className="group scroll-mt-28 rounded-[var(--radius-lg)] border border-line bg-panel shadow-1">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-lg)] px-4 py-3 font-display text-md font-black text-fg hover:bg-accent-soft md:px-5 [&::-webkit-details-marker]:hidden">
        {title}
        <ArrowRight aria-hidden className="size-5 shrink-0 text-fg-subtle transition-transform duration-[var(--dur-fast)] group-open:rotate-90" />
      </summary>
      <div className="border-t border-line p-3 md:p-4">{children}</div>
    </details>
  );
}

/* ========== Detail panels ========== */

/** What every Detail panel of Command Overview needs. Callers ran requireUser(). */
export interface DetailContext {
  date: string;
  sp: QueryState;
  ov: Overview;
  cfg: ViralConfig;
  win: LiveWindow;
  volume: OutletVolume;
}

const OUTLETS = 8;

function IssuesLink({ ctx, label = "Semua isu" }: { ctx: DetailContext; label?: string }) {
  return (
    <Link
      href={hrefWith("/isu", {}, { d: ctx.date })}
      className="inline-flex h-10 items-center gap-1 text-sm font-semibold text-fg-muted hover:text-accent-fg"
    >
      {label}
      <ArrowRight aria-hidden className="size-4" />
    </Link>
  );
}

/* 1 ---------- Ringkasan eksekutif ---------- */

export function SummaryStep({ ctx }: { ctx: DetailContext }) {
  const { notes, dailyBriefId } = ctx.ov;
  const has = notes && (notes.summary || notes.findings.length > 0);
  return (
    <SectionPanel
      title="Ringkasan eksekutif"
      description="Intisari edisi dan temuan kunci dari Daily Brief kurasi."
      actions={
        dailyBriefId && (
          <ButtonLink href={`/laporan/${dailyBriefId}`} variant="secondary" size="sm" icon={<FileText aria-hidden />}>
            Buka Daily Brief
          </ButtonLink>
        )
      }
    >
      {!has ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada edisi kurasi yang memuat ringkasan dan temuan." />
      ) : (
        <div className="space-y-5">
          <FallbackNote from={notes.date} date={ctx.date} />
          {notes.summary && (
            <p className="max-w-[72ch] rounded-[var(--radius-md)] bg-accent-soft px-4 py-3 text-base leading-relaxed text-fg">
              <span className="font-display font-extrabold">Intinya: </span>
              {notes.summary}
            </p>
          )}
          {notes.findings.length > 0 && (
            <div>
              <h3 className="label-caps mb-3">Temuan kunci</h3>
              <ol className="divide-y divide-line">
                {notes.findings.map((f, i) => (
                  <li key={f.title + f.body.slice(0, 24)} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                    <span
                      aria-hidden
                      className="num mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-soft text-xs font-bold text-blue-fg"
                    >
                      {i + 1}
                    </span>
                    <p className="min-w-0 text-base text-fg-muted">
                      {f.title && <span className="font-display font-extrabold text-fg">{f.title} · </span>}
                      {f.body}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {fmtProvenance(notes.provenance) && <p className="meta">Sumber: {fmtProvenance(notes.provenance)}</p>}
        </div>
      )}
    </SectionPanel>
  );
}

/* 2 ---------- Media monitoring ---------- */

/** `groups`: the newest articles of the busiest issues (listLiveByIssue(win, 2), first LIVE_ISSUES; none without volume). */
export function MediaStepView({ ctx, groups }: { ctx: DetailContext; groups: LiveIssueGroup[] }) {
  const { volume, win } = ctx;
  return (
    <SectionPanel
      title="Media monitoring"
      description={`${fmtNumber(volume.total)} berita daring, ${fmtNumber(volume.tagged)} terkait isu terpantau.`}
      meta={`Pipeline · ${fmtWindow(win)}`}
    >
      {volume.total === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada berita pipeline pada jendela edisi ini." />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="min-w-0">
            <h3 className="label-caps mb-3">Media paling aktif</h3>
            <BarList
              label="Jumlah berita per media"
              items={volume.outlets.slice(0, OUTLETS).map((o) => ({ key: o.outlet, label: o.outlet, value: o.articles }))}
            />
          </div>
          <div className="min-w-0 space-y-5">
            <h3 className="label-caps">Terbaru per isu</h3>
            {groups.length === 0 ? (
              <EmptyState className="py-6 md:py-6" description="Belum ada berita yang cocok dengan isu terpantau." />
            ) : (
              groups.map((g) => (
                <div key={g.key}>
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
                    <h4 className="font-display font-extrabold text-fg">{g.label}</h4>
                    <Link
                      href={issueHref(g.key, ctx.date)}
                      className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-fg-muted hover:text-accent-fg"
                    >
                      <span className="num">{fmtNumber(g.total)}</span> berita
                      <ArrowRight aria-hidden className="size-4" />
                    </Link>
                  </div>
                  <ArticleList items={g.articles} />
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </SectionPanel>
  );
}

/* 3 ---------- Peta isu · Viral Meter ---------- */

/** `vm` = issueSeries(heatSpan(date)). */
export function MapStepView({ ctx, vm }: { ctx: DetailContext; vm: IssueSeriesResult }) {
  const { date, ov, cfg } = ctx;
  const span = heatSpan(date);
  return (
    <div className="space-y-4">
      <SectionPanel
        title="Peringkat Viral Meter"
        description="Skala 0–100, warna menurut tier; garis tipis = VM edisi sebelumnya. Klik isu untuk detail."
        actions={<IssuesLink ctx={ctx} label="Tabel isu" />}
      >
        {ov.issues.length === 0 ? (
          <EmptyState />
        ) : (
          <VmRankChart rows={ov.issues} cfg={cfg} hrefFor={(r) => issueHref(r.key, date)} />
        )}
      </SectionPanel>
      <SectionPanel
        title={`Peta panas Viral Meter · ${HEAT_DAYS} hari`}
        description="Satu sel = VM isu pada hari itu; sel putus-putus = belum ada snapshot hari itu."
        meta={`${fmtDate(span.from, "d MMM")} – ${fmtDate(span.to, "d MMM yyyy")}`}
      >
        {vm.issues.length === 0 ? (
          <EmptyState description="Belum ada snapshot Viral Meter di rentang ini." />
        ) : (
          <VmHeatmap series={vm.issues} days={rangeDays(span)} cfg={cfg} hrefFor={(key) => issueHref(key, date)} />
        )}
      </SectionPanel>
    </div>
  );
}

/* 4 ---------- Sentimen ---------- */

const SENTIMENT_PARTS = [
  { key: "positif", label: "Positif", fill: "var(--positive)", ink: "text-positive-fg" },
  { key: "netral", label: "Netral", fill: "var(--neutral-mark)", ink: "text-neutral-fg" },
  { key: "negatif", label: "Negatif", fill: "var(--negative)", ink: "text-negative-fg" },
] as const;

/** `counts` = articleSentiment(win). */
export function SentimentStepView({ ctx, counts }: { ctx: DetailContext; counts: ArticleSentiment }) {
  const score = ctx.ov.scoreNarasi;
  const shares = sentimentShares(counts);
  const rows = ctx.ov.issues
    .filter((r) => r.kontraPct !== null || r.proPct !== null)
    .sort((a, b) => (b.kontraPct ?? -1) - (a.kontraPct ?? -1));
  return (
    <div className="space-y-4">
      <SectionPanel
        title="Sentimen berita daring"
        description={
          shares
            ? `${fmtNumber(shares.labelled)} dari ${fmtNumber(counts.total)} berita pipeline sudah berlabel sentimen.`
            : "Belum ada berita berlabel sentimen pada jendela edisi ini."
        }
        meta={`Pipeline · ${fmtWindow(ctx.win)}`}
      >
        {counts.interim > 0 && <InterimSentimentNote className="mb-4" />}
        {score.value !== null && (
          <p className="mb-4 text-sm text-fg-muted">
            Score Narasi berita daring (% positif − % negatif, Media Summary):{" "}
            <span className="num font-bold text-accent-fg">{fmtSigned(score.value, { digits: Number.isInteger(score.value) ? 0 : 1 })}</span>
            {score.delta !== null && <span className="num"> ({fmtSigned(score.delta, { digits: 1 })} dari titik sebelumnya)</span>}
            {score.stale && score.day && <span> · data per {fmtDate(score.day)}</span>}
          </p>
        )}
        {shares ? (
          <figure>
            <div
              role="img"
              aria-label={`Positif ${shares.positif}%, netral ${shares.netral}%, negatif ${shares.negatif}% dari ${shares.labelled} berita berlabel`}
              className="flex h-4 overflow-hidden rounded-full bg-sunken"
            >
              {SENTIMENT_PARTS.map((p) => (
                <span key={p.key} className="h-full" style={{ width: `${shares[p.key]}%`, background: p.fill }} />
              ))}
            </div>
            <figcaption className="mt-3 grid grid-cols-3 gap-3">
              {SENTIMENT_PARTS.map((p) => (
                <span key={p.key} className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm text-fg-muted">
                    <span aria-hidden className="size-2 rounded-full" style={{ background: p.fill }} />
                    {p.label}
                  </span>
                  <span className={`num block text-xl font-bold ${p.ink}`}>{shares[p.key]}%</span>
                  <span className="num text-xs text-fg-subtle">{fmtNumber(counts[p.key])} berita</span>
                </span>
              ))}
            </figcaption>
          </figure>
        ) : (
          <EmptyState className="py-6 md:py-6" description="Distribusi sentimen tampil begitu label masuk." />
        )}
      </SectionPanel>

      <SectionPanel
        title="Pro dan kontra per isu"
        description="Bagian berita berlabel yang mendukung (pro) atau menekan (kontra) pemerintah, per isu. Sisa = netral."
        actions={<IssuesLink ctx={ctx} />}
      >
        {rows.length === 0 ? (
          <EmptyState className="py-6 md:py-6" title="Menunggu label sentimen" description="% pro dan kontra edisi ini belum dihitung." />
        ) : (
          <ul className="space-y-3" aria-label="Pro dan kontra per isu">
            {rows.map((r) => (
              <li key={r.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_11.5rem]">
                <Link href={issueHref(r.key, ctx.date)} className="truncate text-sm font-semibold text-fg hover:text-accent-fg">
                  {r.label}
                </Link>
                <span
                  role="img"
                  aria-label={`${r.label}: pro ${fmtNumber(r.proPct, { digits: 1 })}%, kontra ${fmtNumber(r.kontraPct, { digits: 1 })}%`}
                  className="flex h-2.5 overflow-hidden rounded-full bg-neutral-soft"
                >
                  <span className="h-full" style={{ width: `${r.proPct ?? 0}%`, background: "var(--positive)" }} />
                  <span className="ml-auto h-full" style={{ width: `${r.kontraPct ?? 0}%`, background: "var(--negative)" }} />
                </span>
                <span className="col-span-2 flex gap-3 text-sm sm:col-span-1 sm:justify-end">
                  <span className="text-positive-fg">
                    Pro <Pct value={r.proPct} />
                  </span>
                  <span className="text-negative-fg">
                    Kontra <Pct value={r.kontraPct} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </SectionPanel>
    </div>
  );
}

/* 5 ---------- Tabel isu ---------- */

export function TableStep({ ctx }: { ctx: DetailContext }) {
  const { issues } = ctx.ov;
  const drawerHref = (r: IssueRow) => hrefWith("/", ctx.sp, { isu: r.key });
  const base: Column<IssueRow>[] = [
    { key: "isu", header: "Isu", render: (r) => <IssueName row={r} />, sortValue: (r) => r.label },
    { key: "vm", header: "VM", align: "right", render: (r) => <span className="num font-semibold">{fmtNumber(r.vm, { digits: 1 })}</span>, sortValue: (r) => r.vm },
    { key: "delta", header: "Δ", align: "right", render: (r) => <Delta value={r.delta} />, sortValue: (r) => r.delta },
    { key: "kontra", header: "Kontra", align: "right", render: (r) => <Pct value={r.kontraPct} />, sortValue: (r) => r.kontraPct },
    { key: "level", header: "Level", render: (r) => <LevelChip level={r.level} /> },
  ];
  const trigger: Column<IssueRow> = {
    key: "trigger",
    header: "Pemicu",
    className: "hidden xl:table-cell max-w-[22rem]",
    render: (r) => <span className="line-clamp-2 text-sm text-fg-muted">{r.trigger ?? "—"}</span>,
  };
  // Pipeline editions print no trigger: leave the column out rather than a column of dashes.
  const columns = issues.some((r) => r.trigger) ? [...base, trigger] : base;
  return (
    <SectionPanel
      title="Tabel isu"
      description="Semua isu edisi ini, diurutkan menurut peringkat. Klik baris untuk detail."
      actions={<IssuesLink ctx={ctx} label="Buka Issue Discovery" />}
    >
      {issues.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {sentimentInterim(issues) && <InterimSentimentNote className="mb-3" />}
          <IssueStackList rows={issues} hrefFor={drawerHref} label="Isu edisi ini" className="md:hidden" />
          <Table
            className="hidden md:block"
            caption="Isu edisi ini"
            columns={columns}
            rows={issues}
            rowKey={(r) => r.key}
            rowHref={drawerHref}
            sort={first(ctx.sp.sort)}
            dense
          />
        </>
      )}
    </SectionPanel>
  );
}

/* 6 ---------- Analisis & rekomendasi ---------- */

const REC_GROUPS = [
  { kind: "arahan_isu", title: "Arahan per isu", note: "Pesan kunci per isu dan pelaksananya." },
  { kind: "usulan_agenda", title: "Usulan agenda", note: "Agenda komunikasi yang diusulkan untuk hari-hari berikut." },
] as const;

/** `recs` = listDailyRecommendations(date). */
export function AnalysisStepView({ ctx, recs }: { ctx: DetailContext; recs: DailyRecommendations }) {
  const groups = REC_GROUPS.map((g) => ({ ...g, items: recs.items.filter((r) => r.kind === g.kind) })).filter((g) => g.items.length);
  return (
    <SectionPanel title="Analisis & rekomendasi" description="Rekomendasi Daily Brief di luar Arahan Tindakan: pesan per isu dan usulan agenda.">
      {groups.length === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada Daily Brief yang memuat rekomendasi per isu." />
      ) : (
        <div className="space-y-6">
          {recs.date && <FallbackNote from={recs.date} date={ctx.date} />}
          {groups.map((g) => (
            <section key={g.kind} aria-labelledby={`rec-${g.kind}`}>
              <h3 id={`rec-${g.kind}`} className="font-display text-base font-extrabold text-fg">
                {g.title}
              </h3>
              <p className="mb-3 text-sm text-fg-subtle">{g.note}</p>
              <ArahanItems items={g.items} hrefFor={(key) => issueHref(key, ctx.date)} />
            </section>
          ))}
        </div>
      )}
    </SectionPanel>
  );
}

/* 7 ---------- Meter detail ---------- */

export function MeterStep({ ctx }: { ctx: DetailContext }) {
  const rows = ctx.ov.issues.filter((r) => r.vm !== null).sort((a, b) => b.vm! - a.vm!);
  return (
    <SectionPanel
      title="Meter detail"
      description={`Viral Meter per isu pada skala 0–100; batas Sedang ${fmtNumber(ctx.cfg.tierGoldMin)}, Tinggi ${fmtNumber(ctx.cfg.tierRedMin)}.`}
      actions={<IssuesLink ctx={ctx} />}
    >
      {rows.length === 0 ? (
        <EmptyState />
      ) : (
        <ul className="grid gap-x-8 md:grid-cols-2" aria-label="Viral Meter per isu">
          {rows.map((r) => (
            <li key={r.key} className="border-b border-line py-3.5">
              <div className="mb-2 flex items-start justify-between gap-3">
                <Link href={issueHref(r.key, ctx.date)} className="min-w-0 font-display font-extrabold text-fg hover:text-accent-fg">
                  {r.label}
                </Link>
                <span className="flex shrink-0 items-center gap-2 text-sm">
                  <Delta value={r.delta} />
                  {r.level && <LevelChip level={r.level} />}
                </span>
              </div>
              <VmMeter vm={r.vm} cfg={ctx.cfg} size="md" />
            </li>
          ))}
        </ul>
      )}
    </SectionPanel>
  );
}

/* 8 ---------- Bukti ---------- */

/** `articles` = listKeyArticles(date), first KEY_ARTICLES. */
export function EvidenceStepView({ ctx, articles }: { ctx: DetailContext; articles: ArticleRow[] }) {
  return (
      <SectionPanel
        title="Bukti terbaru"
        description="Artikel kunci kurasi (31 hari s.d. edisi), terbaru dulu, dengan sumber aslinya."
        actions={
          <Link
            href={hrefWith("/media", {}, { d: ctx.date })}
            className="inline-flex h-10 items-center gap-1 text-sm font-semibold text-fg-muted hover:text-accent-fg"
          >
            Media & Social Watch
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        }
      >
        <KeyArticles articles={articles} empty="Belum ada artikel kunci kurasi sampai edisi ini." />
      </SectionPanel>
  );
}

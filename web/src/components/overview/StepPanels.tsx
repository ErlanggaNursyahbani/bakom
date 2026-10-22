import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import {
  BarList,
  ButtonLink,
  EmptyState,
  FallbackNote,
  InterimSentimentNote,
  LevelChip,
  PendingSentiment,
  SectionPanel,
  SourcePending,
  Table,
  VmMeter,
  type Column,
} from "@/components/ui";
import { ArticleList } from "@/components/issues/IssueEvidence";
import { Delta, IssueName, IssueStackList, Pct } from "@/components/issues/parts";
import {
  fmtProvenance,
  hrefWith,
  issueHref,
  sentimentInterim,
  type IssueRow,
  type QueryState,
} from "@/components/issues/model";
import { KeyArticles } from "@/components/media/KeyArticles";
import { fmtDate, fmtNumber } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import { first } from "@/lib/page";
import { listLiveByIssue, type OutletVolume } from "@/lib/queries/live";
import { listKeyArticles } from "@/lib/queries/media";
import { articleSentiment, listDailyRecommendations, type Overview } from "@/lib/queries/overview";
import { issueSeries } from "@/lib/queries/range";
import { addDays, rangeDays } from "@/lib/range";
import type { ViralConfig } from "@/lib/viral";
import { ArahanItems } from "./ArahanList";
import { sentimentShares, type Step } from "./steps";
import { VmHeatmap } from "./VmHeatmap";
import { VmRankChart } from "./VmRankChart";

export interface StepContext {
  date: string;
  sp: QueryState;
  ov: Overview;
  cfg: ViralConfig;
  win: LiveWindow;
  volume: OutletVolume;
}

/** Days of Viral Meter the "Peta isu" heatmap looks back over, including the edition. */
const HEAT_DAYS = 7;
const OUTLETS = 8;
const LIVE_ISSUES = 5;
const KEY_ARTICLES = 8;

/** The active "Alur Daily Brief Lite" step. Only that step's data is queried. Callers ran requireUser(). */
export function StepPanel({ step, ctx }: { step: Step; ctx: StepContext }) {
  switch (step) {
    case "ringkasan":
      return <SummaryStep ctx={ctx} />;
    case "media":
      return <MediaStep ctx={ctx} />;
    case "peta":
      return <MapStep ctx={ctx} />;
    case "sentimen":
      return <SentimentStep ctx={ctx} />;
    case "tabel":
      return <TableStep ctx={ctx} />;
    case "analisis":
      return <AnalysisStep ctx={ctx} />;
    case "meter":
      return <MeterStep ctx={ctx} />;
    case "bukti":
      return <EvidenceStep ctx={ctx} />;
  }
}

function IssuesLink({ ctx, label = "Semua isu" }: { ctx: StepContext; label?: string }) {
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

function SummaryStep({ ctx }: { ctx: StepContext }) {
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

async function MediaStep({ ctx }: { ctx: StepContext }) {
  const { volume, win } = ctx;
  const groups = volume.total ? (await listLiveByIssue(win, 2)).slice(0, LIVE_ISSUES) : [];
  return (
    <SectionPanel
      title="Media monitoring"
      description={`${fmtNumber(volume.total)} berita daring, ${fmtNumber(volume.tagged)} terkait isu terpantau.`}
      meta={`Pipeline · ${fmtWindow(win)}`}
      actions={<PendingSentiment>Sentimen menunggu label Jev</PendingSentiment>}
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

async function MapStep({ ctx }: { ctx: StepContext }) {
  const { date, ov, cfg } = ctx;
  const span = { from: addDays(date, -(HEAT_DAYS - 1)), to: date };
  const vm = await issueSeries(span);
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

async function SentimentStep({ ctx }: { ctx: StepContext }) {
  const counts = await articleSentiment(ctx.win);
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
        <InterimSentimentNote className="mb-4" />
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

function TableStep({ ctx }: { ctx: StepContext }) {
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

async function AnalysisStep({ ctx }: { ctx: StepContext }) {
  const recs = await listDailyRecommendations(ctx.date);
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

function MeterStep({ ctx }: { ctx: StepContext }) {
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

async function EvidenceStep({ ctx }: { ctx: StepContext }) {
  const articles = (await listKeyArticles(ctx.date)).slice(0, KEY_ARTICLES);
  return (
    <div className="space-y-4">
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
      <SourcePending what="Sebaran isu dan sentimen per provinsi (geo-spasial)" />
    </div>
  );
}

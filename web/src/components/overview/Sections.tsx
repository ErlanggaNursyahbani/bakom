import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, ExternalLink } from "lucide-react";
import { AssignButton } from "@/components/org/AssignButton";
import { Chip, EmptyState, FallbackNote, LevelChip, PendingSentiment, SectionPanel, VmMeter, meterParts, type ChipTone } from "@/components/ui";
import { Delta } from "@/components/issues/parts";
import { explainDrivers, safeUrl, type IssueRow } from "@/components/issues/model";
import { fmtNumber, fmtPercent, fmtSigned } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import { getIssueDrivers } from "@/lib/queries/live";
import { getProvinceMap } from "@/lib/queries/geo";
import { getCriticalIssueNotes, type EditionNotes, type IssueRecommendation } from "@/lib/queries/overview";
import { LEVEL_LABEL, type ViralConfig } from "@/lib/viral";
import { assignSource, firstSentence, fmtActors } from "./model";
import { CriticalTabs } from "./OverviewControls";
import { ProvinceMap } from "./ProvinceMap";

/** Issues shown in "Viral Meter · isu teratas" and "Isu kritis". */
export const TOP_ISSUES = 5;
/** Issue layers offered on the province map besides "Semua isu". */
const MAP_LAYERS = 4;
const RECS = 3;
const PRIORITY_TONE: Record<IssueRecommendation["priority"], ChipTone> = { P1: "negative-solid", P2: "orange", P3: "gold" };

/** The edition's issues with a VM, highest first (the order of both top-5 sections). */
export const topByVm = (issues: readonly IssueRow[], n: number) =>
  issues.filter((r) => r.vm !== null).sort((a, b) => b.vm! - a.vm!).slice(0, n);

/* ---------- Geo-spatial ---------- */

/**
 * "Sebaran isu & sentimen per provinsi" for a window (day or range). `hot` = issues hottest first; the first
 * MAP_LAYERS with located articles become layer chips. Callers ran requireUser().
 */
export async function GeoSection({
  win,
  hot,
  initialLayer,
  issueHrefs,
}: {
  win: LiveWindow;
  hot: readonly { key: string; label: string }[];
  initialLayer?: string;
  issueHrefs: Record<string, string>;
}) {
  const data = await getProvinceMap(win, hot.slice(0, MAP_LAYERS));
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
        <ProvinceMap layers={data.layers} initialLayer={initialLayer} issueHrefs={issueHrefs} />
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
export async function CriticalIssues({ rows, date, win, cfg }: { rows: IssueRow[]; date: string; win: LiveWindow; cfg: ViralConfig }) {
  const [notes, drivers] = await Promise.all([
    getCriticalIssueNotes(
      date,
      rows.map((r) => r.key),
      RECS,
    ),
    Promise.all(rows.map((r) => getIssueDrivers(r.key, win))),
  ]);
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
}: {
  row: IssueRow;
  no: number;
  of: number;
  date: string;
  analysis: string[];
  recs: IssueRecommendation[];
  drivers: Awaited<ReturnType<typeof getIssueDrivers>>;
  cfg: ViralConfig;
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
                  <AssignButton
                    editionDate={rec.editionDate}
                    source={assignSource(rec)}
                    sourceRef={String(rec.id)}
                    what={rec.action}
                    informed={rec.actors.join(", ") || null}
                    whenText={rec.timing}
                    priority={rec.priority}
                    isu={r.label}
                  />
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

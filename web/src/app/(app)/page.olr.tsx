"use client";

import { useMemo, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, ExternalLink } from "lucide-react";
import {
  BlufCard,
  Chip,
  EmptyState,
  FallbackNote,
  InterimSentimentInfo,
  KPI,
  KPIRow,
  LevelChip,
  PendingSentiment,
  Reveal,
  SectionPanel,
  StatusChip,
  Table,
  VmMeter,
  meterParts,
  type BlufTone,
  type ChipTone,
  type Column,
} from "@/components/ui";
import { ArahanList } from "@/components/overview/ArahanList";
import { arahanCopyText, firstSentence, fmtActors } from "@/components/overview/model";
import { CopyButton, CriticalTabs } from "@/components/overview/OverviewControls";
import { ProvinceMap } from "@/components/overview/ProvinceMap";
import { Delta } from "@/components/issues/parts";
import { explainDrivers, issueHref, issuesTakeaway, safeUrl, sentimentInterim, sentimentPending, type IssueDrivers, type IssueRow } from "@/components/issues/model";
import { fmtNumber, fmtPercent, fmtSigned } from "@/lib/format";
import { fmtWindow } from "@/lib/live";
import type { OlrOverview, OlrOverviewDay } from "@/lib/olr/types";
import type { EditionNotes, IssueRecommendation } from "@/lib/queries/overview";
import { LEVEL_CODE, LEVEL_LABEL, type Level, type ViralConfig } from "@/lib/viral";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { olrFetch } from "@/lib/olr/client/core";
import { useOlr } from "@/lib/olr/client/useOlr";
import type { GeoHeadline } from "@/lib/geo/mentions";

// OLR build: Command Overview rendered in the browser from one GET /api/olr/overview?d= call. The sections
// mirror (app)/page.tsx; the ones whose real versions are server components are re-drawn here from the payload.

/** Province drawer headlines are not in the payload (size budget): one small call when a province opens. */
const headlinesLoader = (date: string) => async (layer: string, prov: string) => {
  const q = new URLSearchParams({ d: date, layer, prov });
  return (await olrFetch<GeoHeadline[]>("GET", `/api/olr/overview/headlines?${q}`)).data ?? [];
};

const LEVEL_TONE: Record<Level, { bluf: BlufTone; chip: ChipTone }> = {
  waspada: { bluf: "gold", chip: "gold" },
  siaga: { bluf: "orange", chip: "orange" },
  krisis: { bluf: "negative", chip: "negative-solid" },
};
const PRIORITY_TONE: Record<IssueRecommendation["priority"], ChipTone> = { P1: "negative-solid", P2: "orange", P3: "gold" };

function ViralTop({ rows, cfg }: { rows: IssueRow[]; cfg: ViralConfig }) {
  return (
    <SectionPanel
      title="Viral Meter · isu teratas"
      description={`Skala 0–100: di atas ${fmtNumber(cfg.tierRedMin)} siapkan respons, ${fmtNumber(cfg.tierGoldMin)}–${fmtNumber(cfg.tierRedMin)} pantau.`}
    >
      {rows.length === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada Viral Meter pada edisi ini." />
      ) : (
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Lima isu dengan Viral Meter tertinggi">
          {rows.map((r, i) => (
            <li key={r.key} className="min-w-0">
              <a href="#detail-tabel" className="flex h-full flex-col gap-2.5 rounded-[var(--radius-md)] border border-line bg-surface p-3.5 hover:border-accent-line hover:bg-accent-soft">
                <span className="flex items-start gap-2">
                  <span className="num mt-0.5 text-xs font-bold text-fg-subtle">{i + 1}</span>
                  <span className="line-clamp-2 min-w-0 font-display font-extrabold text-fg lg:min-h-[2lh]">{r.label}</span>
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

function KeyFindings({ notes, date }: { notes: EditionNotes | null; date: string }) {
  const items = notes?.findings.slice(0, 5) ?? [];
  return (
    <SectionPanel title="Temuan kunci" description="Dari Daily Brief kurasi; kalimat pertama tiap temuan.">
      {items.length === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada edisi kurasi yang memuat temuan kunci." />
      ) : (
        <>
          <FallbackNote from={notes!.date} date={date} className="mb-3" />
          <ol className="grid gap-x-8 md:grid-cols-2">
            {items.map((f, i) => (
              <li key={f.title + i} className="flex gap-3 border-b border-line py-3">
                <span aria-hidden className="num mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-soft text-xs font-bold text-blue-fg">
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

function CriticalCard({ row: r, no, of, date, analysis, recs, drivers, cfg }: {
  row: IssueRow;
  no: number;
  of: number;
  date: string;
  analysis: string[];
  recs: IssueRecommendation[];
  drivers: IssueDrivers | undefined;
  cfg: ViralConfig;
}) {
  const key = drivers?.headlines[0];
  const keyHref = safeUrl(key?.url);
  const why = drivers ? explainDrivers(drivers) : null;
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
                  <ExternalLink aria-hidden className="ml-1.5 inline size-4 align-[-2px] text-fg-subtle" />
                </a>
              ) : (
                <p className="font-display text-md font-black text-pretty text-fg">{key.title}</p>
              )}
              <p className="meta mt-1">{[key.outlet, `dimuat ${fmtNumber(key.outlets)} media`].filter(Boolean).join(" · ")}</p>
            </>
          ) : (
            <p className="font-display text-md font-black text-pretty text-fg">{context ?? "Belum ada berita pipeline untuk isu ini di jendela edisi."}</p>
          )}
        </div>
        <div className="space-y-2 rounded-[var(--radius-md)] bg-sunken px-3 py-2.5">
          <VmMeter vm={r.vm} cfg={cfg} />
          <p className="flex items-center justify-between gap-2 text-sm text-fg-muted">
            Kontra
            {r.kontraPct === null ? <PendingSentiment /> : <span className="num text-lg font-bold text-negative-fg">{fmtPercent(r.kontraPct, { digits: 0 })}</span>}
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
              <li key={rec.id} className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-md)] border border-line bg-surface-2 p-3.5">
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
              </li>
            ))}
          </ol>
        )}
      </section>
    </article>
  );
}

function DetailPanel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <details id={`detail-${id}`} className="group scroll-mt-28 rounded-[var(--radius-lg)] border border-line bg-surface shadow-1">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-lg)] px-4 py-3 font-display text-md font-black text-fg hover:bg-accent-soft md:px-5 [&::-webkit-details-marker]:hidden">
        {title}
        <ArrowRight aria-hidden className="size-5 shrink-0 text-fg-subtle transition-transform group-open:rotate-90" />
      </summary>
      <div className="border-t border-line p-3 md:p-4">{children}</div>
    </details>
  );
}

const ISSUE_COLUMNS = (cfg: ViralConfig): Column<IssueRow>[] => [
  { key: "label", header: "Isu", render: (r) => <span className="font-semibold text-fg">{r.label}</span> },
  { key: "vm", header: "Viral Meter", render: (r) => <VmMeter vm={r.vm} cfg={cfg} /> },
  { key: "delta", header: "Δ", align: "right", render: (r) => <Delta value={r.delta} /> },
  { key: "level", header: "Level", render: (r) => (r.level ? <LevelChip level={r.level} /> : "—") },
];

function Overview({ d }: { d: OlrOverviewDay }) {
  const { overview: ov, cfg, date } = d;
  const issues = ov.issues;
  const byKey = new Map(issues.map((r) => [r.key, r]));
  const top = d.topKeys.map((k) => byKey.get(k)).filter((r): r is IssueRow => !!r);
  const status = d.status;
  const issueHrefs = Object.fromEntries(issues.map((r) => [r.key, issueHref(r.key, date)]));
  const loadHeadlines = useMemo(() => headlinesLoader(date), [date]);
  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={d.dateline}
        title={ov.edition.headline ?? issuesTakeaway(issues)}
        status={{
          label: "Status nasional",
          value: status ? LEVEL_LABEL[status] : "—",
          tone: status ? LEVEL_TONE[status].bluf : "default",
          chip: (
            <span className="flex items-center gap-1">
              <StatusChip tone={status ? LEVEL_TONE[status].chip : "neutral"}>
                {status ? `${LEVEL_CODE[status]} · ${fmtNumber(d.highTier)} isu VM tinggi` : sentimentPending(issues) ? "Menunggu label" : "Belum ada level"}
              </StatusChip>
              {status && sentimentInterim(issues) && !ov.edition.statusLevel && <InterimSentimentInfo align="end" />}
            </span>
          ),
        }}
      />

      <KPIRow>
        <KPI label="Isu dipantau" value={issues.length} unit="isu" tone="accent" hint="edisi ini" />
        <KPI label="VM tinggi" value={d.highTier} unit="isu" tone={d.highTier ? "alert" : "default"} hint={`di atas ${fmtNumber(cfg.tierRedMin)}`} />
        <KPI label="Berita dipindai" value={d.map.scanned} tone="blue" hint={fmtWindow(d.window)} />
        <KPI label="Arahan P1" value={ov.arahan.length} tone="gold" hint="dari Daily Brief" />
      </KPIRow>

      <SectionPanel
        title="Sebaran isu & sentimen per provinsi"
        description="Berita pipeline yang menyebut provinsi, ibu kota atau kota besarnya. Net = % positif − % negatif berita berlabel; di bawah 10 berita berlabel tidak disimpulkan."
        meta={`${fmtNumber(d.map.scanned)} berita dipindai · ${fmtWindow(d.window)}`}
      >
        {d.map.scanned === 0 ? (
          <EmptyState className="py-6 md:py-6" description="Belum ada berita pipeline pada jendela ini." />
        ) : (
          <ProvinceMap key={date} layers={d.map.layers} issueHrefs={issueHrefs} loadHeadlines={loadHeadlines} />
        )}
      </SectionPanel>

      <Reveal className="space-y-6 md:space-y-8">
        <ViralTop rows={top} cfg={cfg} />
        <KeyFindings notes={ov.notes} date={date} />
      </Reveal>

      <SectionPanel eyebrow="Isu kritis · analisis & rekomendasi" title={`${fmtNumber(top.length)} isu yang menentukan pesan 24–72 jam`} description="Pilih isu; panah kiri/kanan berpindah antar-isu.">
        {top.length === 0 ? (
          <EmptyState className="py-6 md:py-6" description="Belum ada isu dengan Viral Meter pada edisi ini." />
        ) : (
          <CriticalTabs
            key={date}
            label="Pilih isu kritis"
            tabs={top.map((r, i) => ({
              key: r.key,
              label: r.label,
              dot: meterParts(r.vm, cfg)?.fill ?? "var(--neutral-mark)",
              panel: (
                <CriticalCard
                  row={r}
                  no={i + 1}
                  of={top.length}
                  date={date}
                  analysis={d.critical.notes.analysis[r.key] ?? []}
                  recs={d.critical.notes.recs[r.key] ?? []}
                  drivers={d.critical.drivers[r.key]}
                  cfg={cfg}
                />
              ),
            }))}
          />
        )}
      </SectionPanel>

      <ArahanList items={ov.arahan} date={date} from={ov.arahanDate} actions={ov.arahan.length > 0 && <CopyButton text={arahanCopyText(ov.arahan)} />} />

      <section aria-labelledby="detail-h" className="space-y-3">
        <div>
          <h2 id="detail-h" className="eyebrow">
            Detail
          </h2>
          <p className="text-sm text-fg-subtle">buka bila perlu · semua tetap mengikuti filter tanggal</p>
        </div>
        <DetailPanel id="tabel" title="Tabel isu">
          <Table caption="Isu edisi ini" columns={ISSUE_COLUMNS(cfg)} rows={issues} rowKey={(r) => r.key} dense />
        </DetailPanel>
        <DetailPanel id="bukti" title="Bukti lapangan · berita kunci">
          {d.detail.keyArticles.length === 0 ? (
            <p className="text-sm text-fg-subtle">Belum ada berita kunci.</p>
          ) : (
            <ol className="divide-y divide-line">
              {d.detail.keyArticles.map((a) => (
                <li key={a.id} className="py-2.5 text-sm">
                  <span className="block font-semibold text-fg">{a.title}</span>
                  <span className="meta">{a.outlet}</span>
                </li>
              ))}
            </ol>
          )}
        </DetailPanel>
      </section>
    </div>
  );
}

export default function OverviewPage() {
  const d = useSearchParams().get("d");
  const q = useOlr<OlrOverview>(`/api/olr/overview${d ? `?d=${encodeURIComponent(d)}` : ""}`);
  const day = q.data?.day as OlrOverviewDay | null | undefined;
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  return (
    <div className={q.loading ? "opacity-60 transition-opacity" : undefined}>
      {day ? <Overview d={day} /> : <EmptyState description="Belum ada edisi brief." />}
    </div>
  );
}

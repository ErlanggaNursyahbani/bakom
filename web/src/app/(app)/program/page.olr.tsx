"use client";

import { useSearchParams } from "next/navigation";
import { BlufCard, EmptyState, FallbackNote, PageHeader, Reveal, SectionLegend, StatusChip } from "@/components/ui";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { withParams } from "@/components/people/url";
import { TIER_COLOR } from "@/components/issues/parts";
import { ProgramCard } from "@/components/programs/ProgramCard";
import { Portfolio } from "@/components/programs/Portfolio";
import { ProgramTrendCard } from "@/components/programs/ProgramTrendCard";
import {
  portfolioRows,
  programsBody,
  programsRangeTakeaway,
  programsTakeaway,
  rankProgramVm,
  rankPrograms,
  type ProgramRow,
} from "@/components/programs/model";
import { fmtNumber } from "@/lib/format";
import { useOlr } from "@/lib/olr/client/useOlr";
import type { OlrProgram } from "@/lib/olr/types";
import { coverage, fmtCoverage, fmtSpan, rangeDays, rangeQuery } from "@/lib/range";
import { TIER_LABEL, type ViralConfig } from "@/lib/viral";

// OLR build: /program rendered in the browser from one GET /api/olr/program call (same sections as
// (app)/program/page.tsx; ?urut= sorts the portfolio here without a data call).

const QUESTION = "Bagaimana persepsi program prioritas?";

type Day = Extract<OlrProgram, { mode: "day" }>;
type Range = Extract<OlrProgram, { mode: "range" }>;

/** Curated program cards (client PDFs), most urgent first: Siaga/Krisis, then VM. */
function ProgramCards({
  programs,
  href,
  cfg,
  history,
}: {
  programs: ProgramRow[];
  href: (key: string) => string;
  cfg: ViralConfig;
  history?: Record<string, (number | null)[]> | null;
}) {
  const trend = (p: ProgramRow) => (p.issueKey ? history?.[p.issueKey] : undefined);
  return (
    <section aria-label="Kartu program">
      <SectionLegend
        className="mb-4"
        items={[
          { label: "Pro (media sosial)", color: "var(--positive)" },
          { label: "Kontra (media sosial)", color: "var(--negative)" },
        ]}
      />
      <Reveal as="ul" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {rankPrograms(programs).map((p) => (
          <li key={p.key}>
            <ProgramCard p={p} href={href(p.key)} cfg={cfg} trend={trend(p)} />
          </li>
        ))}
      </Reveal>
    </section>
  );
}

function ProgramDay({ data, sort }: { data: Day; sort: string | null }) {
  const { date, progDate, programs, issues, cfg, source } = data;
  const hasCards = !!progDate && programs.length > 0;
  if (!date || (!hasCards && source === "kurasi")) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Program prioritas" />
        <EditionEmpty what="Kartu program prioritas" date={date} latest={data.latestProgram} path="/program" />
      </>
    );
  }
  const href = (key: string) => withParams(`/program/${encodeURIComponent(key)}`, { d: date });
  const urgent = programs.filter((p) => p.level === "siaga" || p.level === "krisis").length;
  const portfolio = (
    <Portfolio
      rows={portfolioRows(source, issues, programs)}
      source={source}
      asOf={source === "pipeline" ? date : (progDate ?? date)}
      cfg={cfg}
      href={href}
      articles={new Map(Object.entries(data.articles))}
      sort={sort}
    />
  );

  if (!hasCards) {
    return (
      <div className="space-y-6 md:space-y-8">
        <PageHeader eyebrow={QUESTION} title="Program prioritas" />
        <EditionEmpty what="Kartu program prioritas" date={date} latest={data.latestProgram} path="/program" />
        {portfolio}
      </div>
    );
  }

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`Program prioritas · kartu ${data.progLabel}`}
        title={programsTakeaway(programs)}
        status={{
          label: "Program Siaga",
          value: fmtNumber(urgent),
          tone: urgent ? "orange" : "default",
          chip: <StatusChip tone="neutral">dari {fmtNumber(programs.length)} program</StatusChip>,
        }}
        meta={`Daily Brief · ${fmtNumber(programs.length)} program`}
      >
        {programsBody(programs)}
      </BlufCard>

      <FallbackNote from={progDate} date={date} />

      <ProgramCards programs={programs} cfg={cfg} history={data.history} href={href} />

      {portfolio}
    </div>
  );
}

/**
 * Range mode: each program's Viral Meter across the span (its linked issue's snapshots; gaps stay gaps), then
 * the curated cards from the latest curated edition up to the span's end.
 */
function ProgramRange({ data }: { data: Range }) {
  const { span, cfg, programs, progDate } = data;
  const href = (key: string) => withParams(`/program/${encodeURIComponent(key)}`, data.keep);
  const trends = rankProgramVm(data.all);
  const days = rangeDays(span);

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`Program prioritas · ${data.rangeLabel}`}
        title={programsRangeTakeaway(trends)}
        meta={`Viral Meter · ${fmtCoverage(coverage(data.vmDays, span))}`}
      />

      <section aria-labelledby="pg-trend">
        <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h2 id="pg-trend" className="font-display text-md font-black text-fg">
              Tren Viral Meter per program
            </h2>
            <p className="mt-1 text-sm text-fg-muted">
              VM isu yang terkait dengan tiap program, {fmtSpan(span.from, span.to)}. Hari tanpa snapshot dibiarkan kosong.
            </p>
          </div>
          <SectionLegend
            items={[
              { label: TIER_LABEL.grey, color: TIER_COLOR.grey },
              { label: TIER_LABEL.gold, color: TIER_COLOR.gold },
              { label: TIER_LABEL.red, color: TIER_COLOR.red },
              { label: `Ambang ${cfg.tierGoldMin} / ${cfg.tierRedMin}`, color: "var(--line-strong)", shape: "dash" },
            ]}
          />
        </header>
        {trends.length ? (
          <Reveal as="ul" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {trends.map((t) => (
              <li key={t.key} className="min-w-0">
                <ProgramTrendCard
                  name={t.name}
                  href={href(t.key)}
                  series={t.series}
                  days={days}
                  gold={cfg.tierGoldMin}
                  red={cfg.tierRedMin}
                />
              </li>
            ))}
          </Reveal>
        ) : (
          <EmptyState description="Belum ada program prioritas yang terdaftar." />
        )}
      </section>

      <section aria-labelledby="pg-cards">
        <h2 id="pg-cards" className="mb-3 font-display text-md font-black text-fg">
          Kartu program kurasi
        </h2>
        {programs.length ? (
          <>
            <CuratedNote from={progDate} span={span} className="mb-4" />
            <ProgramCards programs={programs} cfg={cfg} href={href} />
          </>
        ) : (
          <EmptyState description="Belum ada edisi kurasi yang memuat kartu program sampai akhir rentang ini." />
        )}
      </section>
    </div>
  );
}

export default function ProgramPage() {
  const sp = useSearchParams();
  const q = useOlr<OlrProgram>(`/api/olr/program${rangeQuery(sp)}`);
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  const d = q.data;
  return (
    <div className={q.loading ? "opacity-60 transition-opacity" : undefined}>
      {d.mode === "range" ? <ProgramRange data={d} /> : <ProgramDay data={d} sort={sp.get("urut")} />}
    </div>
  );
}

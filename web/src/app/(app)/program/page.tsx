import { EmptyState, FallbackNote, PageHeader, Reveal, SectionLegend } from "@/components/ui";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { ProgramCard } from "@/components/programs/ProgramCard";
import { ProgramTrendCard } from "@/components/programs/ProgramTrendCard";
import { TIER_COLOR } from "@/components/programs/VmMiniChart";
import { programsRangeTakeaway, programsTakeaway, rankProgramVm, rankPrograms, type ProgramRow } from "@/components/programs/model";
import { withParams } from "@/components/people/url";
import { requireUser } from "@/lib/auth";
import type { SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { latestProgramEdition, listAllPrograms, listPrograms } from "@/lib/queries/programs";
import { listVmHistory } from "@/lib/queries/issues";
import { issueSeries, resolvePageRange, type PageRange } from "@/lib/queries/range";
import { coverage, fmtCoverage, fmtSpan, rangeDays, rangeLabel, rangeParams } from "@/lib/range";
import { getViralConfig } from "@/lib/settings";
import { TIER_LABEL, type ViralConfig } from "@/lib/viral";
import { editionLabel } from "@/lib/running";
import { getRunning } from "@/lib/edition";

const QUESTION = "Bagaimana persepsi program prioritas?";
/** Editions in each card's VM sparkline. */
const TREND_EDITIONS = 7;

/** Curated program cards (client PDFs): Siaga/Krisis first, then the rest. */
function ProgramCards({
  programs,
  href,
  cfg,
  history,
  Heading = "h2",
}: {
  programs: ProgramRow[];
  href: (key: string) => string;
  cfg: ViralConfig;
  history?: Map<string, (number | null)[]>;
  Heading?: "h2" | "h3";
}) {
  const trend = (p: ProgramRow) => (p.issueKey ? history?.get(p.issueKey) : undefined);
  const ranked = rankPrograms(programs);
  const urgent = ranked.filter((p) => p.level === "siaga" || p.level === "krisis");
  const others = ranked.filter((p) => !urgent.includes(p));
  return (
    <>
      <SectionLegend
        className="mb-6"
        items={[
          { label: "Pro (media sosial)", color: "var(--positive)" },
          { label: "Kontra (media sosial)", color: "var(--negative)" },
        ]}
      />

      {urgent.length > 0 && (
        <section aria-labelledby="pg-urgent" className="mb-10">
          <Heading id="pg-urgent" className="mb-3 text-md font-bold text-fg">
            Perlu perhatian
          </Heading>
          <Reveal as="ul" className="grid gap-4 md:grid-cols-2">
            {urgent.map((p) => (
              <li key={p.key}>
                <ProgramCard p={p} href={href(p.key)} cfg={cfg} trend={trend(p)} featured />
              </li>
            ))}
          </Reveal>
        </section>
      )}

      {others.length > 0 && (
        <section aria-labelledby="pg-others">
          <Heading id="pg-others" className="mb-3 text-md font-bold text-fg">
            {urgent.length ? "Program lain yang dipantau" : "Program dipantau"}
          </Heading>
          <Reveal as="ul" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {others.map((p) => (
              <li key={p.key}>
                <ProgramCard p={p} href={href(p.key)} cfg={cfg} trend={trend(p)} />
              </li>
            ))}
          </Reveal>
        </section>
      )}
    </>
  );
}

export default async function ProgramPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (page?.state.mode === "range") return <ProgramRange page={page} />;
  const date = page?.state.date ?? null;
  // Program cards fall back to the latest edition that has them.
  const progDate = date ? await latestEditionWith("program_snapshots", date) : null;
  const [programs, cfg, history] = await Promise.all([
    progDate ? listPrograms(progDate) : Promise.resolve([]),
    getViralConfig(),
    date ? listVmHistory(date, TREND_EDITIONS) : Promise.resolve(undefined),
  ]);
  if (!date || !progDate || programs.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Program prioritas" />
        <EditionEmpty what="Kartu program prioritas" date={date} latest={await latestProgramEdition()} path="/program" />
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={QUESTION}
        meta={`Kartu program ${progDate ? editionLabel(progDate, await getRunning()) : "edisi —"} · ${programs.length} program`}
        title={programsTakeaway(programs)}
      />

      <FallbackNote from={progDate} date={date} className="mb-4" />

      <ProgramCards
        programs={programs}
        cfg={cfg}
        history={history}
        href={(key) => withParams(`/program/${encodeURIComponent(key)}`, { d: date })}
      />
    </>
  );
}

/**
 * Range mode: each program's Viral Meter across the span (its linked issue's snapshots; gaps stay gaps), then
 * the curated cards from the latest curated edition up to the span's end.
 */
async function ProgramRange({ page }: { page: PageRange }) {
  const { span } = page;
  const [all, vm, progDate, cfg] = await Promise.all([
    listAllPrograms(),
    issueSeries(span),
    latestEditionWith("program_snapshots", span.to),
    getViralConfig(),
  ]);
  const programs = progDate ? await listPrograms(progDate) : [];
  const keep = rangeParams(page.state, page.latest);
  const href = (key: string) => withParams(`/program/${encodeURIComponent(key)}`, keep);
  const byIssue = new Map(vm.issues.map((s) => [s.key, s]));
  const trends = rankProgramVm(all.map((p) => ({ ...p, series: (p.issueKey && byIssue.get(p.issueKey)) || null })));
  const days = rangeDays(span);

  return (
    <>
      <PageHeader
        eyebrow={QUESTION}
        meta={`Viral Meter · ${rangeLabel(page.state)} · ${fmtCoverage(coverage(vm.days, span))}`}
        title={programsRangeTakeaway(trends)}
      />

      <section aria-labelledby="pg-trend" className="mb-12">
        <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h2 id="pg-trend" className="text-md font-bold text-fg">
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

      <h2 className="mb-3 text-md font-bold text-fg">Kartu program kurasi</h2>
      {programs.length ? (
        <>
          <CuratedNote from={progDate} span={span} className="mb-4" />
          <ProgramCards programs={programs} cfg={cfg} href={href} Heading="h3" />
        </>
      ) : (
        <EmptyState description="Belum ada edisi kurasi yang memuat kartu program sampai akhir rentang ini." />
      )}
    </>
  );
}

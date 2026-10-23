import { BlufCard, EmptyState, FallbackNote, PageHeader, Reveal, SectionLegend, StatusChip } from "@/components/ui";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { ProgramCard } from "@/components/programs/ProgramCard";
import { Portfolio } from "@/components/programs/Portfolio";
import { ProgramTrendCard } from "@/components/programs/ProgramTrendCard";
import { TIER_COLOR } from "@/components/issues/parts";
import {
  programsBody,
  programsRangeTakeaway,
  programsTakeaway,
  portfolioRows,
  rankProgramVm,
  rankPrograms,
  type PortfolioSource,
  type ProgramRow,
} from "@/components/programs/model";
import { withParams } from "@/components/people/url";
import { requireUser } from "@/lib/auth";
import { fmtNumber } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { getLiveWindow } from "@/lib/queries/live";
import {
  countIssueArticles,
  latestProgramEdition,
  listAllPrograms,
  listProgramIssues,
  listPrograms,
} from "@/lib/queries/programs";
import { listVmHistory } from "@/lib/queries/issues";
import { issueSeries, resolvePageRange, type PageRange } from "@/lib/queries/range";
import { addDays, coverage, fmtCoverage, fmtSpan, rangeDays, rangeLabel, rangeParams } from "@/lib/range";
import { getViralConfig } from "@/lib/settings";
import { TIER_LABEL, type ViralConfig } from "@/lib/viral";
import { editionLabel } from "@/lib/running";
import { getRunning } from "@/lib/edition";

const QUESTION = "Bagaimana persepsi program prioritas?";
/** Editions in each card's VM sparkline. */
const TREND_EDITIONS = 7;
/** News days behind the portfolio's "Berita 7 hari". */
const ARTICLE_DAYS = 7;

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
  history?: Map<string, (number | null)[]>;
}) {
  const trend = (p: ProgramRow) => (p.issueKey ? history?.get(p.issueKey) : undefined);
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

export default async function ProgramPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (page?.state.mode === "range") return <ProgramRange page={page} />;
  const date = page?.state.date ?? null;
  // Program cards fall back to the latest edition that has them.
  const progDate = date ? await latestEditionWith("program_snapshots", date) : null;
  const [programs, issues, cfg, history, running] = await Promise.all([
    progDate ? listPrograms(progDate) : Promise.resolve([]),
    date ? listProgramIssues(date) : Promise.resolve([]),
    getViralConfig(),
    date ? listVmHistory(date, TREND_EDITIONS) : Promise.resolve(undefined),
    getRunning(),
  ]);
  const hasCards = !!progDate && programs.length > 0;
  // The map uses the edition's own curated cards; on a pipeline edition, the linked issues' snapshots of that day.
  const source: PortfolioSource =
    progDate === date || !issues.some((p) => p.vm !== null) ? "kurasi" : "pipeline";
  if (!date || (!hasCards && source === "kurasi")) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Program prioritas" />
        <EditionEmpty what="Kartu program prioritas" date={date} latest={await latestProgramEdition()} path="/program" />
      </>
    );
  }

  // "Berita 7 hari": the linked issues' pipeline articles over the 7 news days ending at the selected edition.
  const win = await getLiveWindow(date);
  const articles = await countIssueArticles(
    issues.flatMap((p) => (p.issueKey ? [p.issueKey] : [])),
    { from: new Date(`${addDays(date, -ARTICLE_DAYS)}T07:00:00+07:00`), to: win.to },
  );
  const href = (key: string) => withParams(`/program/${encodeURIComponent(key)}`, { d: date });
  const urgent = programs.filter((p) => p.level === "siaga" || p.level === "krisis").length;
  const portfolio = (
    <Portfolio
      rows={portfolioRows(source, issues, programs)}
      source={source}
      asOf={source === "pipeline" ? date : (progDate ?? date)}
      cfg={cfg}
      href={href}
      articles={articles}
      sort={first(sp.urut) ?? null}
    />
  );

  if (!hasCards) {
    return (
      <div className="space-y-6 md:space-y-8">
        <PageHeader eyebrow={QUESTION} title="Program prioritas" />
        <EditionEmpty what="Kartu program prioritas" date={date} latest={await latestProgramEdition()} path="/program" />
        {portfolio}
      </div>
    );
  }

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`Program prioritas · kartu ${editionLabel(progDate, running)}`}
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

      <ProgramCards programs={programs} cfg={cfg} history={history} href={href} />

      {portfolio}
    </div>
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
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`Program prioritas · ${rangeLabel(page.state)}`}
        title={programsRangeTakeaway(trends)}
        meta={`Viral Meter · ${fmtCoverage(coverage(vm.days, span))}`}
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

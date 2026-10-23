import { notFound } from "next/navigation";
import {
  AlignmentChip,
  BlufCard,
  ButtonLink,
  Chip,
  Drawer,
  EmptyState,
  FallbackNote,
  KPI,
  KPIRow,
  PageHeader,
  Reveal,
  StatusChip,
  StepTabs,
} from "@/components/ui";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { InstitutionDetailBody } from "@/components/people/InstitutionDetailBody";
import { InstitutionsPanel } from "@/components/people/InstitutionsPanel";
import { GovernorsPanel, GroupSentimentPanel } from "@/components/people/KlGroupPanels";
import { MentionsPanel } from "@/components/people/MentionsPanel";
import { MisalignedPanel } from "@/components/people/MisalignedPanel";
import { OfficialsPanel } from "@/components/people/OfficialsPanel";
import { RegisterPanel, StatementFlags } from "@/components/people/RegisterPanel";
import { StatementDetail } from "@/components/people/StatementDetail";
import {
  countAlignments,
  countAlignmentsBy,
  emptyCounts,
  governors,
  groupSentiment,
  institutionTypeLabel,
  institutionVmSummary,
  misalignedFirst,
  parseRegisterFilters,
  peopleTakeaway,
  scopeLabel,
  speakerOf,
} from "@/components/people/model";
import { withParams } from "@/components/people/url";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtNumber } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { getLiveWindow, rankOfficialMentions } from "@/lib/queries/live";
import {
  getInstitution,
  latestStatementEdition,
  listInstitutions,
  listOfficials,
  listStatements,
  listStatementsIn,
  type RangeStatementRow,
} from "@/lib/queries/people";
import { resolvePageRange } from "@/lib/queries/range";
import { fmtCoverage, fmtSpan, rangeLabel, rangeParams } from "@/lib/range";
import { getViralConfig } from "@/lib/settings";
import { editionLabel } from "@/lib/running";
import { getRunning } from "@/lib/edition";

const QUESTION = "Siapa bicara apa, dan apakah sejalan?";
const EMPTY_TITLE = "Belum ada pernyataan pejabat yang terpetakan";
const TABS = ["instansi", "pejabat", "register"] as const;
type Tab = (typeof TABS)[number];
const MENTION_LIMIT = 8;
const GOVERNOR_LIMIT = 6;

export default async function KlPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (!page) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title={EMPTY_TITLE} />
        <EditionEmpty what="Peta pernyataan pejabat" date={null} latest={null} path="/kl" />
      </>
    );
  }
  // Day mode: the selected edition, as before. Range mode: the register over the span, the live layer over the
  // span's window, and the curated sections from the latest curated edition up to the span's end.
  const span = page.state.mode === "range" ? page.span : null;
  const date = page.span.to;
  const keep: Record<string, string> = span ? rangeParams(page.state, page.latest) : { d: date };
  const [stDate, sentDate, win] = await Promise.all([
    latestEditionWith("statements", date),
    latestEditionWith("official_sentiment", date),
    span ? page.window : getLiveWindow(date),
  ]);
  const [statements, mentions] = await Promise.all([
    span ? listStatementsIn(span) : stDate ? listStatements(stDate) : Promise.resolve([]),
    // Every named official (governors are picked from the full ranking); the mentions panel shows the top ones.
    rankOfficialMentions(win, Number.MAX_SAFE_INTEGER),
  ]);
  const mentionsPanel = (
    <MentionsPanel rows={mentions.officials.slice(0, MENTION_LIMIT)} scanned={mentions.scanned} win={win} date={date} span={span ?? undefined} keep={keep} />
  );
  const rangeMeta = `${rangeLabel(page.state)} · ${fmtCoverage(page.coverage)}`;
  if (span && statements.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title={EMPTY_TITLE} meta={rangeMeta} />
        {mentionsPanel}
        <EmptyState
          className="mt-6"
          description={`Register kurasi belum memuat pernyataan bertanggal ${fmtSpan(span.from, span.to)}.`}
          action={
            stDate ? (
              <ButtonLink href={`/kl?d=${stDate}`} variant="secondary" size="sm">
                Buka register edisi {fmtDate(stDate)}
              </ButtonLink>
            ) : undefined
          }
        />
      </>
    );
  }
  if (statements.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title={EMPTY_TITLE} meta={editionLabel(date, await getRunning(), true)} />
        {mentionsPanel}
        <div className="mt-6">
          <EditionEmpty what="Peta pernyataan pejabat" date={date} latest={await latestStatementEdition()} path="/kl" />
        </div>
      </>
    );
  }
  // Pejabat/Instansi sentiment: its own fallback edition (usually the same as the statements').
  const sentimentDate = sentDate ?? date;

  const tabParam = first(sp.tab);
  const tab: Tab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "instansi";
  // Institutions always: the BLUF counts the K/L at a high Viral Meter (only those with a measured VM).
  const [officials, institutions, cfg] = await Promise.all([
    // Always: the Pejabat tab and "Sentimen per kelompok pejabat".
    listOfficials(sentimentDate, statements),
    listInstitutions(sentimentDate, statements),
    getViralConfig(),
  ]);
  const counts = countAlignments(statements);
  // Foreign governments carry a VM series too, but they are not Indonesian K/L: left out of the BLUF count.
  const vm = institutionVmSummary(
    institutions.filter((i) => i.type !== "negara_lain"),
    cfg.tierRedMin,
  );
  const speakingInstitutions = new Set(statements.map((s) => s.institutionAbbr).filter(Boolean)).size;
  // KPI links jump down to the filtered register (#tampilan); without the hash the page stays at the top.
  const reg = (patch: Record<string, string>) => `${withParams("/kl", { ...keep, tab: "register" }, patch)}#tampilan`;
  // A range lists several registers, whose printed numbers repeat: there the drawer is keyed by id, prefixed so
  // an id kept in the URL when switching back to a day never opens the statement with that printed number.
  const itemOf = (s: { id: number; no: number }) => (span ? `i${s.id}` : String(s.no));
  // Registers the range's statements come from (provenance; the newest first).
  const registers = span ? [...new Set((statements as RangeStatementRow[]).map((s) => s.editionDate))].sort().reverse() : [];

  // Layer 2 drawers, selected through the URL.
  const item = tab === "register" ? first(sp.item) : undefined;
  const statement = item ? statements.find((s) => itemOf(s) === item) : undefined;
  if (item && !statement) notFound();
  const kiAbbr = tab === "instansi" ? first(sp.ki) : undefined;
  const inst = kiAbbr ? await getInstitution(sentimentDate, kiAbbr) : null;
  if (kiAbbr && !inst) notFound();
  if (statement) await auditView(user.id, "/kl", { ...keep, statement: statement.no });
  if (inst) await auditView(user.id, "/kl", { ...keep, institution: inst.abbr });

  const kpiHint = "buka di register";
  const curatedLine = span
    ? `${fmtNumber(statements.length)} pernyataan bertanggal ${fmtSpan(span.from, span.to)} · register edisi ${registers.map((d) => fmtDate(d)).join(", ")}`
    : `Peta pernyataan ${stDate ? editionLabel(stDate, await getRunning()) : "edisi —"}`;

  return (
    <div className="space-y-6 md:space-y-8">
      <BlufCard
        eyebrow={`${QUESTION} · ${rangeLabel(page.state)}`}
        title={peopleTakeaway(statements)}
        meta={span ? `${curatedLine} · ${fmtCoverage(page.coverage)}` : curatedLine}
        status={
          vm.measured > 0
            ? {
                label: `Instansi VM > ${fmtNumber(cfg.tierRedMin)}`,
                value: fmtNumber(vm.high),
                tone: vm.high > 0 ? "negative" : "default",
                chip: <StatusChip tone="neutral">dari {fmtNumber(vm.measured)} terukur</StatusChip>,
              }
            : undefined
        }
      >
        <p>
          <span className="num text-fg">{fmtNumber(statements.length)}</span> pernyataan dari{" "}
          <span className="num text-fg">{fmtNumber(speakingInstitutions)}</span> instansi terpetakan di register.
          {vm.top && (
            <>
              {" "}
              Viral Meter K/L tertinggi: <strong className="font-bold text-fg">{vm.top.abbr}</strong> (
              <span className="num text-fg">{fmtNumber(vm.top.vm, { digits: 1 })}</span>) pada isu {scopeLabel(vm.top.topic)}.
            </>
          )}
        </p>
      </BlufCard>

      {!span && <FallbackNote from={stDate} date={date} />}

      <Reveal>
        <KPIRow>
          <KPI
            label="Perlu diselaraskan"
            value={counts.perlu_diselaraskan}
            href={reg({ al: "perlu_diselaraskan" })}
            tone={counts.perlu_diselaraskan > 0 ? "gold" : "default"}
            hint={kpiHint}
          />
          <KPI
            label="Menekan"
            value={counts.menekan}
            href={reg({ al: "menekan" })}
            tone={counts.menekan > 0 ? "alert" : "default"}
            hint={kpiHint}
          />
          <KPI
            label="Pernyataan baru"
            value={statements.filter((s) => s.isNew).length}
            href={reg({ baru: "1" })}
            tone="blue"
            hint={span ? "ditandai baru di register" : "sejak edisi sebelumnya"}
          />
          <KPI
            label="Pemicu respons negatif"
            value={statements.filter((s) => s.isTrigger).length}
            href={reg({ pemicu: "1" })}
            tone="orange"
            hint={kpiHint}
          />
        </KPIRow>
      </Reveal>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <MisalignedPanel
          rows={misalignedFirst(statements)}
          itemHref={(s) => withParams("/kl", { ...keep, tab: "register" }, { item: itemOf(s) })}
          registerHref={{
            menekan: reg({ al: "menekan" }),
            perlu: reg({ al: "perlu_diselaraskan" }),
          }}
        />
        {mentionsPanel}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <GroupSentimentPanel rows={groupSentiment(officials)} from={sentDate ? fmtDate(sentDate, "d MMM") : null} />
        <GovernorsPanel rows={governors(mentions.officials).slice(0, GOVERNOR_LIMIT)} win={win} keep={keep} />
      </div>

      <section aria-label="Tampilan K/L" className="space-y-4">
        <StepTabs
          id="tampilan"
          label="Tampilan K/L"
          defaultValue="instansi"
          className="scroll-mt-28"
          tabs={[
            { value: "instansi", label: "Instansi" },
            { value: "pejabat", label: "Pejabat" },
            { value: "register", label: "Register pernyataan" },
          ]}
        />

        {(tab === "pejabat" || tab === "instansi") &&
          (span ? <CuratedNote from={sentDate} span={span} /> : sentDate !== stDate && <FallbackNote from={sentDate} date={date} />)}
        {tab === "pejabat" && <OfficialsPanel rows={officials} sp={sp} keep={keep} />}
        {tab === "instansi" && <InstitutionsPanel rows={institutions} sp={sp} cfg={cfg} />}
        {tab === "register" && (
          <RegisterPanel statements={statements} filters={parseRegisterFilters(sp)} sp={sp} keep={keep} itemOf={itemOf} />
        )}
      </section>

      {statement && (
        <Drawer
          closeHref={withParams("/kl", sp, { item: null })}
          eyebrow={`Pernyataan no. ${statement.no} · ${fmtDate(statement.date)}`}
          title={speakerOf(statement)}
          headerExtra={
            <>
              <AlignmentChip alignment={statement.alignment} />
              <StatementFlags s={statement} />
            </>
          }
        >
          <StatementDetail s={statement} keep={keep} />
        </Drawer>
      )}
      {inst && (
        <Drawer
          closeHref={withParams("/kl", sp, { ki: null })}
          eyebrow={`Instansi · ${institutionTypeLabel(inst.type)}`}
          title={inst.name}
          headerExtra={<Chip>{inst.abbr}</Chip>}
        >
          <InstitutionDetailBody
            inst={inst}
            counts={countAlignmentsBy(statements, (s) => s.institutionAbbr).get(inst.abbr) ?? emptyCounts()}
            keep={keep}
          />
        </Drawer>
      )}
    </div>
  );
}

import { notFound } from "next/navigation";
import { AlignmentChip, ButtonLink, Chip, Drawer, EmptyState, FallbackNote, KPI, KPIRow, PageHeader, Tabs } from "@/components/ui";
import { CuratedNote } from "@/components/people/CuratedNote";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { InstitutionDetailBody } from "@/components/people/InstitutionDetailBody";
import { InstitutionsPanel } from "@/components/people/InstitutionsPanel";
import { MentionsPanel } from "@/components/people/MentionsPanel";
import { OfficialsPanel } from "@/components/people/OfficialsPanel";
import { RegisterPanel, StatementFlags } from "@/components/people/RegisterPanel";
import { StatementDetail } from "@/components/people/StatementDetail";
import {
  countAlignments,
  countAlignmentsBy,
  emptyCounts,
  institutionTypeLabel,
  parseRegisterFilters,
  peopleTakeaway,
  speakerOf,
} from "@/components/people/model";
import { withParams } from "@/components/people/url";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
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
const TABS = ["pejabat", "instansi", "register"] as const;
type Tab = (typeof TABS)[number];
const MENTION_LIMIT = 8;

export default async function TokohPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = await resolvePageRange(sp);
  if (!page) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Tokoh & K/L" />
        <EditionEmpty what="Peta pernyataan pejabat" date={null} latest={null} path="/tokoh" />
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
    rankOfficialMentions(win, MENTION_LIMIT),
  ]);
  const mentionsPanel = (
    <MentionsPanel
      rows={mentions.officials}
      scanned={mentions.scanned}
      win={win}
      date={date}
      span={span ?? undefined}
      keep={keep}
      className="mb-10"
    />
  );
  const rangeMeta = `${rangeLabel(page.state)} · ${fmtCoverage(page.coverage)}`;
  if (span && statements.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Tokoh & K/L" meta={rangeMeta} />
        {mentionsPanel}
        <EmptyState
          description={`Register kurasi belum memuat pernyataan bertanggal ${fmtSpan(span.from, span.to)}.`}
          action={
            stDate ? (
              <ButtonLink href={`/tokoh?d=${stDate}`} variant="secondary" size="sm">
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
        <PageHeader eyebrow={QUESTION} title="Tokoh & K/L" meta={editionLabel(date, await getRunning(), true)} />
        {mentionsPanel}
        <EditionEmpty what="Peta pernyataan pejabat" date={date} latest={await latestStatementEdition()} path="/tokoh" />
      </>
    );
  }
  // Pejabat/Instansi sentiment: its own fallback edition (usually the same as the statements').
  const sentimentDate = sentDate ?? date;

  const tabParam = first(sp.tab);
  const tab: Tab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "pejabat";
  const [officials, institutions, cfg] = await Promise.all([
    tab === "pejabat" ? listOfficials(sentimentDate, statements) : Promise.resolve([]),
    tab === "instansi" ? listInstitutions(sentimentDate, statements) : Promise.resolve([]),
    getViralConfig(),
  ]);
  const counts = countAlignments(statements);
  // KPI links jump down to the filtered register (#tampilan); without the hash the page stays at the top.
  const reg = (patch: Record<string, string>) => `${withParams("/tokoh", { ...keep, tab: "register" }, patch)}#tampilan`;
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
  if (statement) await auditView(user.id, "/tokoh", { ...keep, statement: statement.no });
  if (inst) await auditView(user.id, "/tokoh", { ...keep, institution: inst.abbr });

  return (
    <>
      <PageHeader
        eyebrow={QUESTION}
        meta={span ? rangeMeta : `Peta pernyataan ${stDate ? editionLabel(stDate, await getRunning()) : "edisi —"} · ${statements.length} pernyataan terpetakan`}
        title={peopleTakeaway(statements)}
      />

      {span ? (
        <p className="meta mb-4">
          {statements.length} pernyataan bertanggal {fmtSpan(span.from, span.to)} · register edisi{" "}
          {registers.map((d) => fmtDate(d)).join(", ")}
        </p>
      ) : (
        <FallbackNote from={stDate} date={date} className="mb-4" />
      )}
      <KPIRow className="mb-10">
        <KPI
          label="Perlu diselaraskan"
          value={counts.perlu_diselaraskan}
          href={reg({ al: "perlu_diselaraskan" })}
          hint="buka di register"
        />
        <KPI
          label="Menekan"
          value={counts.menekan}
          href={reg({ al: "menekan" })}
          tone={counts.menekan > 0 ? "alert" : "default"}
          hint="buka di register"
        />
        <KPI
          label="Pernyataan baru"
          value={statements.filter((s) => s.isNew).length}
          href={reg({ baru: "1" })}
          hint={span ? "ditandai baru di register" : "sejak edisi sebelumnya"}
        />
        <KPI
          label="Pemicu respons negatif"
          value={statements.filter((s) => s.isTrigger).length}
          href={reg({ pemicu: "1" })}
          hint="buka di register"
        />
      </KPIRow>

      {mentionsPanel}

      <Tabs
        id="tampilan"
        label="Tampilan Tokoh & K/L"
        className="mb-6 scroll-mt-24"
        tabs={[
          { value: "pejabat", label: "Pejabat" },
          { value: "instansi", label: "Instansi" },
          { value: "register", label: "Register pernyataan" },
        ]}
      />

      {(tab === "pejabat" || tab === "instansi") &&
        (span ? (
          <CuratedNote from={sentDate} span={span} className="mb-4" />
        ) : (
          sentDate !== stDate && <FallbackNote from={sentDate} date={date} className="mb-4" />
        ))}
      {tab === "pejabat" && <OfficialsPanel rows={officials} sp={sp} keep={keep} />}
      {tab === "instansi" && <InstitutionsPanel rows={institutions} sp={sp} cfg={cfg} />}
      {tab === "register" && (
        <RegisterPanel statements={statements} filters={parseRegisterFilters(sp)} sp={sp} keep={keep} itemOf={itemOf} />
      )}

      {statement && (
        <Drawer
          closeHref={withParams("/tokoh", sp, { item: null })}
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
          closeHref={withParams("/tokoh", sp, { ki: null })}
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
    </>
  );
}

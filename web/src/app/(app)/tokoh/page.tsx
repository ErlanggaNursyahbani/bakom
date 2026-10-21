import { notFound } from "next/navigation";
import { AlignmentChip, Chip, Drawer, KPI, KPIRow, PageHeader, Tabs } from "@/components/ui";
import { EditionEmpty } from "@/components/people/EditionEmpty";
import { InstitutionDetailBody } from "@/components/people/InstitutionDetailBody";
import { InstitutionsPanel } from "@/components/people/InstitutionsPanel";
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
import { resolveEditionDate } from "@/lib/edition";
import { fmtDate } from "@/lib/format";
import { first, type SearchParams } from "@/lib/page";
import { getInstitution, latestStatementEdition, listInstitutions, listOfficials, listStatements } from "@/lib/queries/people";
import { getViralConfig } from "@/lib/settings";

const QUESTION = "Siapa bicara apa, dan apakah sejalan?";
const TABS = ["pejabat", "instansi", "register"] as const;
type Tab = (typeof TABS)[number];

export default async function TokohPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const date = await resolveEditionDate(sp.d);
  const statements = date ? await listStatements(date) : [];
  if (!date || statements.length === 0) {
    return (
      <>
        <PageHeader eyebrow={QUESTION} title="Tokoh & K/L" />
        <EditionEmpty what="Peta pernyataan pejabat" date={date} latest={await latestStatementEdition()} path="/tokoh" />
      </>
    );
  }

  const tabParam = first(sp.tab);
  const tab: Tab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "pejabat";
  const [officials, institutions, cfg] = await Promise.all([
    tab === "pejabat" ? listOfficials(date, statements) : Promise.resolve([]),
    tab === "instansi" ? listInstitutions(date, statements) : Promise.resolve([]),
    getViralConfig(),
  ]);
  const counts = countAlignments(statements);
  const reg = (patch: Record<string, string>) => withParams("/tokoh", { d: date, tab: "register" }, patch);

  // Layer 2 drawers, selected through the URL.
  const item = tab === "register" ? first(sp.item) : undefined;
  const statement = item ? statements.find((s) => String(s.no) === item) : undefined;
  if (item && !statement) notFound();
  const kiAbbr = tab === "instansi" ? first(sp.ki) : undefined;
  const inst = kiAbbr ? await getInstitution(date, kiAbbr) : null;
  if (kiAbbr && !inst) notFound();
  if (statement) await auditView(user.id, "/tokoh", { d: date, statement: statement.no });
  if (inst) await auditView(user.id, "/tokoh", { d: date, institution: inst.abbr });

  return (
    <>
      <PageHeader
        eyebrow={QUESTION}
        meta={`Edisi ${fmtDate(date)} · ${statements.length} pernyataan terpetakan`}
        title={peopleTakeaway(statements)}
      />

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
          hint="sejak edisi sebelumnya"
        />
        <KPI
          label="Pemicu respons negatif"
          value={statements.filter((s) => s.isTrigger).length}
          href={reg({ pemicu: "1" })}
          hint="buka di register"
        />
      </KPIRow>

      <Tabs
        label="Tampilan Tokoh & K/L"
        className="mb-6"
        tabs={[
          { value: "pejabat", label: "Pejabat" },
          { value: "instansi", label: "Instansi" },
          { value: "register", label: "Register pernyataan" },
        ]}
      />

      {tab === "pejabat" && <OfficialsPanel rows={officials} sp={sp} date={date} />}
      {tab === "instansi" && <InstitutionsPanel rows={institutions} sp={sp} cfg={cfg} />}
      {tab === "register" && <RegisterPanel statements={statements} filters={parseRegisterFilters(sp)} sp={sp} date={date} />}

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
          <StatementDetail s={statement} date={date} />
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
            date={date}
          />
        </Drawer>
      )}
    </>
  );
}
